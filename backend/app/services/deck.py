"""
Deck generation service: LLM → JSON slide outline → Presenton PPTX + PDF → slide images.

generate_deck() returns {title, slides, file_id, pdf_file_id, slide_image_ids}
  - slides:          list of {title, bullets} dicts (text fallback)
  - file_id:         base64url-encoded PPTX path  (download)
  - pdf_file_id:     base64url-encoded PDF path   (unused by frontend, kept for compat)
  - slide_image_ids: list of base64url-encoded JPEG image paths (visual preview)
"""
import asyncio
import base64
import json
import logging
import os
from typing import Any, Dict, List, Optional

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

# Volume mount path: presenton_data is mounted here in the backend container.
PRESENTON_DATA = "/presenton_data"

DECK_SYSTEM_PROMPT = """\
You are a presentation designer. Generate a PowerPoint slide deck outline as JSON.

Return ONLY valid JSON with this exact structure — no markdown fences, no other text:
{
  "title": "Presentation Title",
  "slides": [
    {
      "title": "Slide Title",
      "bullets": ["Point 1", "Point 2", "Point 3"]
    }
  ]
}

Guidelines:
- Include 8-12 slides total
- Each slide has a clear, concise title and 3-5 bullet points
- Bullet points should be short, impactful phrases
- First slide is a title/intro slide (bullets = [] or a single subtitle string)
- Last slide is a key takeaways or next steps slide
- Return ONLY the JSON object, nothing else
"""


async def generate_deck(
    topic: str,
    model_id: str,
    research_context: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Generate a deck for *topic*. Returns {title, slides, file_id, pdf_file_id, slide_image_ids}.

    Steps:
      1. Call Chlorophyll's LLM to get a JSON slide outline (for text fallback).
      2. Convert the outline to slides_markdown and POST to Presenton → PPTX.
      3. Call Presenton's export endpoint to render a PDF via Puppeteer.
      4. Use PyMuPDF to convert PDF pages to JPEG images stored on the shared volume.
      5. Return the outline + file IDs + image IDs.
    """
    slide_data = await _generate_outline(topic, model_id, research_context)
    slides_markdown = _to_slides_markdown(slide_data["slides"])

    pptx_file_id, presentation_id = await _presenton_generate_pptx(
        topic, slides_markdown
    )

    pdf_file_id = ""
    slide_image_ids: List[str] = []
    try:
        pdf_file_id = await _presenton_export_pdf(presentation_id)
        slide_image_ids = await _generate_slide_images(pdf_file_id, presentation_id)
    except Exception as e:
        logger.warning(
            "PDF/slide image generation failed for presentation %s: %s",
            presentation_id, e,
        )

    return {
        "title": slide_data.get("title", topic),
        "slides": slide_data.get("slides", []),
        "file_id": pptx_file_id,
        "pdf_file_id": pdf_file_id,
        "slide_image_ids": slide_image_ids,
    }


# ── Step 1: LLM slide outline ─────────────────────────────────────────────────

async def _generate_outline(
    topic: str, model_id: str, research_context: Optional[str]
) -> Dict:
    provider = settings.get_provider_for_model(model_id)
    if not provider:
        raise ValueError(f"No provider configured for model '{model_id}'")

    user_content = f"Create a slide deck outline about: {topic}"
    if research_context:
        user_content += f"\n\nUse this research context:\n{research_context[:8000]}"

    if provider.provider_type == "anthropic":
        return await _outline_anthropic(provider, model_id, user_content)
    return await _outline_openai(provider, model_id, user_content)


async def _outline_anthropic(provider, model_id: str, user_content: str) -> Dict:
    from anthropic import AsyncAnthropic

    extra: Dict = {}
    if provider.api_key_header and provider.api_key_header.lower() not in (
        "x-api-key", "authorization"
    ):
        extra[provider.api_key_header] = provider.api_key or ""

    client = AsyncAnthropic(
        base_url=provider.base_url or None,
        api_key=provider.api_key or "none",
        default_headers=extra if extra else None,
    )
    response = await client.messages.create(
        model=model_id,
        max_tokens=4096,
        system=DECK_SYSTEM_PROMPT,
        messages=[{"role": "user", "content": user_content}],
    )
    text = next(
        (b.text for b in response.content if getattr(b, "type", None) == "text"), ""
    )
    return _parse_json(text)


async def _outline_openai(provider, model_id: str, user_content: str) -> Dict:
    from openai import AsyncOpenAI

    if provider.api_key_header and provider.api_key_header.lower() != "authorization":
        client = AsyncOpenAI(
            base_url=provider.base_url or None,
            api_key="none",
            default_headers={provider.api_key_header: provider.api_key or ""},
        )
    else:
        client = AsyncOpenAI(
            base_url=provider.base_url or None,
            api_key=provider.api_key or "none",
        )

    response = await client.chat.completions.create(
        model=model_id,
        max_tokens=4096,
        messages=[
            {"role": "system", "content": DECK_SYSTEM_PROMPT},
            {"role": "user", "content": user_content},
        ],
    )
    text = response.choices[0].message.content or ""
    return _parse_json(text)


def _parse_json(text: str) -> Dict:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[-1]
        if "```" in text:
            text = text[: text.rfind("```")]
    start = text.find("{")
    end = text.rfind("}") + 1
    if start >= 0 and end > start:
        text = text[start:end]
    try:
        return json.loads(text)
    except json.JSONDecodeError as e:
        logger.error("Failed to parse deck JSON: %s\nText: %s", e, text[:500])
        raise ValueError(f"LLM returned invalid JSON for deck outline: {e}")


# ── Step 2: slides_markdown conversion ───────────────────────────────────────

def _to_slides_markdown(slides: List[Dict]) -> List[str]:
    result = []
    for slide in slides:
        title = slide.get("title", "")
        bullets = slide.get("bullets", [])
        md = f"# {title}"
        if bullets:
            md += "\n\n" + "\n".join(f"- {b}" for b in bullets)
        result.append(md)
    return result


# ── Step 3: Presenton PPTX generation ────────────────────────────────────────

def _encode_path(presenton_path: str) -> str:
    """Convert '/app_data/exports/foo.pptx' → base64url file_id."""
    relative = presenton_path.removeprefix("/app_data/")
    return base64.urlsafe_b64encode(relative.encode()).decode().rstrip("=")


def _encode_relative(relative_path: str) -> str:
    """Encode a relative path (from volume root) as a base64url file_id."""
    return base64.urlsafe_b64encode(relative_path.encode()).decode().rstrip("=")


def _decode_file_id(file_id: str) -> str:
    """Decode a base64url file_id back to a relative path."""
    padded = file_id + "=" * (-len(file_id) % 4)
    return base64.urlsafe_b64decode(padded).decode("utf-8")


async def _presenton_generate_pptx(
    topic: str, slides_markdown: List[str]
) -> tuple[str, str]:
    """Returns (pptx_file_id, presentation_id)."""
    url = f"{settings.PRESENTON_URL}/api/v1/ppt/presentation/generate"
    payload = {
        "content": topic,
        "slides_markdown": slides_markdown,
        "n_slides": len(slides_markdown),
        "include_title_slide": False,
        "export_as": "pptx",
        "tone": "professional",
        "verbosity": "concise",
        "web_search": False,
    }

    async with httpx.AsyncClient(timeout=180) as client:
        resp = await client.post(url, json=payload)
        resp.raise_for_status()
        result = resp.json()

    pptx_file_id = _encode_path(result["path"])
    presentation_id = str(result["presentation_id"])
    return pptx_file_id, presentation_id


# ── Step 4: Presenton PDF export (Puppeteer screenshot of rendered slides) ───

async def _presenton_export_pdf(presentation_id: str) -> str:
    """
    Asks Presenton to render the presentation as a PDF via Puppeteer.
    Returns pdf_file_id (base64url-encoded path).
    """
    url = f"{settings.PRESENTON_URL}/api/v1/ppt/presentation/export"
    payload = {"id": presentation_id, "export_as": "pdf"}

    async with httpx.AsyncClient(timeout=180) as client:
        resp = await client.post(url, json=payload)
        resp.raise_for_status()
        result = resp.json()

    return _encode_path(result["path"])


# ── Step 5: Convert PDF pages to JPEG images using PyMuPDF ──────────────────

async def _generate_slide_images(pdf_file_id: str, presentation_id: str) -> List[str]:
    """Run PDF→JPEG conversion in a thread pool to avoid blocking the event loop."""
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(
        None, _generate_slide_images_sync, pdf_file_id, presentation_id
    )


def _generate_slide_images_sync(pdf_file_id: str, presentation_id: str) -> List[str]:
    """
    Synchronous: open the PDF from the shared volume, render each page to JPEG,
    store under images/slides/{presentation_id}/, return list of encoded image IDs.
    """
    try:
        import fitz  # PyMuPDF
    except ImportError:
        logger.warning("PyMuPDF not installed — slide image generation disabled")
        return []

    if not pdf_file_id:
        return []

    pdf_relative = _decode_file_id(pdf_file_id)          # e.g. "exports/Title.pdf"
    pdf_path = os.path.join(PRESENTON_DATA, pdf_relative)

    if not os.path.isfile(pdf_path):
        logger.warning("PDF not found at %s, skipping slide image generation", pdf_path)
        return []

    slides_rel_dir = f"images/slides/{presentation_id}"
    slides_abs_dir = os.path.join(PRESENTON_DATA, slides_rel_dir)
    os.makedirs(slides_abs_dir, exist_ok=True)

    image_ids: List[str] = []
    try:
        doc = fitz.open(pdf_path)
        mat = fitz.Matrix(1.5, 1.5)  # 1.5× scale → ~1920×1080 for 16:9 slides

        for i, page in enumerate(doc):
            pix = page.get_pixmap(matrix=mat, colorspace=fitz.csRGB)
            img_relative = f"{slides_rel_dir}/slide_{i}.jpg"
            img_path = os.path.join(PRESENTON_DATA, img_relative)
            img_bytes = pix.tobytes(output="jpeg", jpg_quality=88)
            with open(img_path, "wb") as f:
                f.write(img_bytes)
            image_ids.append(_encode_relative(img_relative))

        doc.close()
        logger.info(
            "Generated %d slide images for presentation %s", len(image_ids), presentation_id
        )
    except Exception as e:
        logger.error("Slide image generation error for presentation %s: %s", presentation_id, e)

    return image_ids

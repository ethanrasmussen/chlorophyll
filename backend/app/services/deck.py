"""
Deck generation service: LLM → JSON slide outline → Presenton PPTX.

generate_deck() returns {title, slides, file_id}
  - slides: list of {title, bullets} dicts (used for in-chat preview)
  - file_id: base64url-encoded Presenton path, used by decks_router to proxy download
"""
import base64
import json
import logging
from typing import Any, Dict, List, Optional

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

# ── Slide outline prompt (generates JSON for preview + slides_markdown for Presenton) ──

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
    Generate a deck for *topic*. Returns {title, slides, file_id}.

    Steps:
      1. Call Chlorophyll's configured LLM to get a JSON slide outline (for preview).
      2. Convert the outline to slides_markdown for Presenton.
      3. POST to Presenton to generate a styled PPTX.
      4. Return the outline + a file_id that encodes the Presenton download path.
    """
    slide_data = await _generate_outline(topic, model_id, research_context)
    slides_markdown = _to_slides_markdown(slide_data["slides"])
    file_id = await _presenton_generate(topic, slides_markdown)

    return {
        "title": slide_data.get("title", topic),
        "slides": slide_data.get("slides", []),
        "file_id": file_id,
    }


# ── Step 1: Generate slide outline via LLM ────────────────────────────────────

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


# ── Step 2: Convert outline to slides_markdown ────────────────────────────────

def _to_slides_markdown(slides: List[Dict]) -> List[str]:
    """Convert [{title, bullets}] to a list of markdown strings for Presenton."""
    result = []
    for slide in slides:
        title = slide.get("title", "")
        bullets = slide.get("bullets", [])
        md = f"# {title}"
        if bullets:
            md += "\n\n" + "\n".join(f"- {b}" for b in bullets)
        result.append(md)
    return result


# ── Step 3: Call Presenton and return file_id ─────────────────────────────────

async def _presenton_generate(topic: str, slides_markdown: List[str]) -> str:
    """
    POST to Presenton's generation endpoint.
    Returns a base64url-encoded file_id derived from the returned path.
    """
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

    # result["path"] is e.g. "/app_data/exports/My_Deck.pptx"
    path: str = result["path"]
    relative = path.removeprefix("/app_data/")  # "exports/My_Deck.pptx"

    # Encode as URL-safe base64 (no padding) so it's safe in a URL path segment
    file_id = base64.urlsafe_b64encode(relative.encode()).decode().rstrip("=")
    return file_id

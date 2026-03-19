"""
Deck generation service: LLM → JSON slide data → .pptx file.

generate_deck() returns {title, slides, file_id}
"""
import json
import logging
import os
import uuid
from typing import Any, Dict, List, Optional

from app.config import settings

logger = logging.getLogger(__name__)

DECKS_DIR = "/tmp/decks"

DECK_SYSTEM_PROMPT = """\
You are a presentation designer. Generate a PowerPoint slide deck as JSON.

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
- Include 6-12 slides total
- Each slide has a clear, concise title and 3-6 bullet points
- Bullet points should be short, impactful phrases (not full sentences)
- First slide is the title slide (bullets = [] or a single subtitle)
- Last slide is a summary or key takeaways slide
- Return ONLY the JSON object, nothing else
"""


async def generate_deck(
    topic: str,
    model_id: str,
    research_context: Optional[str] = None,
) -> Dict[str, Any]:
    """Generate a deck for *topic*. Returns {title, slides, file_id}."""
    provider = settings.get_provider_for_model(model_id)
    if not provider:
        raise ValueError(f"No provider configured for model '{model_id}'")

    user_content = f"Create a slide deck about: {topic}"
    if research_context:
        user_content += f"\n\nUse this research context:\n{research_context[:8000]}"

    if provider.provider_type == "anthropic":
        slide_data = await _call_anthropic(provider, model_id, user_content)
    else:
        slide_data = await _call_openai(provider, model_id, user_content)

    file_id = str(uuid.uuid4())
    _create_pptx(slide_data, file_id)

    return {
        "title": slide_data.get("title", topic),
        "slides": slide_data.get("slides", []),
        "file_id": file_id,
    }


async def _call_anthropic(provider, model_id: str, user_content: str) -> Dict:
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


async def _call_openai(provider, model_id: str, user_content: str) -> Dict:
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
    # Strip markdown code fences if present
    if text.startswith("```"):
        text = text.split("\n", 1)[-1]
        if text.endswith("```"):
            text = text[: text.rfind("```")]
    # Find outermost JSON object
    start = text.find("{")
    end = text.rfind("}") + 1
    if start >= 0 and end > start:
        text = text[start:end]
    try:
        return json.loads(text)
    except json.JSONDecodeError as e:
        logger.error("Failed to parse deck JSON: %s\nText: %s", e, text[:500])
        raise ValueError(f"LLM returned invalid JSON for deck: {e}")


def _create_pptx(slide_data: Dict, file_id: str) -> str:
    """Build a .pptx file and save it; returns the file path."""
    from pptx import Presentation
    from pptx.util import Inches, Pt

    os.makedirs(DECKS_DIR, exist_ok=True)

    prs = Presentation()
    prs.slide_width = Inches(13.33)
    prs.slide_height = Inches(7.5)

    slides: List[Dict] = slide_data.get("slides", [])

    for i, slide_info in enumerate(slides):
        layout = prs.slide_layouts[0] if i == 0 else prs.slide_layouts[1]
        slide = prs.slides.add_slide(layout)

        title_ph = slide.shapes.title
        if title_ph:
            title_ph.text = slide_info.get("title", "")

        bullets: List[str] = slide_info.get("bullets", [])
        if bullets and len(slide.placeholders) > 1:
            body_ph = slide.placeholders[1]
            tf = body_ph.text_frame
            tf.clear()
            for j, bullet in enumerate(bullets):
                p = tf.paragraphs[0] if j == 0 else tf.add_paragraph()
                p.text = bullet
                p.level = 0

    file_path = os.path.join(DECKS_DIR, f"{file_id}.pptx")
    prs.save(file_path)
    return file_path

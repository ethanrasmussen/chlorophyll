"""
Design generation service: LLM → interactive HTML widget → assembled document → saved file.

generate_design() returns {file_id, title}
  - file_id: base64url-encoded path to the saved HTML file
  - title:   short description of the generated widget
"""
import base64
import html as _html_module
import logging
import os
import re
import uuid
from pathlib import Path
from typing import Any, Dict

from app.config import settings

logger = logging.getLogger(__name__)

PRESENTON_DATA = "/presenton_data"

# ── Skill documents ──────────────────────────────────────────────────────────

_SKILLS_DIR = Path(__file__).parent.parent / "skills"


def _load_skill(name: str) -> str:
    path = _SKILLS_DIR / f"{name}.txt"
    try:
        return path.read_text(encoding="utf-8")
    except Exception:
        logger.warning("Could not load skill file: %s", path)
        return ""


_MASTER_PLAYBOOK = _load_skill("master-agent-playbook")
_SVG_SKILL = _load_skill("svg-diagram-skill")
_SKILLS_VOL2 = _load_skill("agent-skills-vol2")

_EDIT_SYSTEM_PROMPT = f"""\
You are an expert frontend developer editing an existing HTML widget embedded in a chat interface.

The user will provide the current widget body HTML and a description of changes to make.
Respond with ONLY the modified HTML body content — no markdown fences, no explanation.

Rules (same as original):
1. Return ONLY HTML — no markdown fences, no prose
2. Never hardcode colors — use CSS variables (--color-text-primary, --color-background-primary, etc.)
3. No outer background wrapper
4. Use full width: top-level elements width: 100%
5. External CDN libraries allowed: cdnjs.cloudflare.com, esm.sh, cdn.jsdelivr.net, unpkg.com
6. Preserve existing functionality unless the user asks to change it

{_MASTER_PLAYBOOK}
"""

# ── System prompt ─────────────────────────────────────────────────────────────

DESIGN_SYSTEM_PROMPT = f"""\
You are an expert frontend developer generating interactive HTML widgets that are embedded inside a chat interface as sandboxed iframes.

The user describes what they want. You must respond with ONLY the HTML body content — no <!DOCTYPE>, no <html>, no <head>, no <body> tags, and no markdown code fences. Just the raw HTML elements that go inside the widget.

Your output will be wrapped in a full design system document with:
- CSS variables for automatic light/dark mode theming
- Styled form elements (buttons, inputs, selects, sliders)
- Bridge JS: window.sendPrompt(text) sends a follow-up chat message, window.openLink(url) opens links

CRITICAL OUTPUT RULES:
1. Return ONLY HTML content — no markdown fences, no explanation text, no prose before or after
2. Never hardcode colors — always use CSS variables (--color-text-primary, --color-background-primary, etc.)
3. No outer background wrapper — the design system provides the page background
4. Use full width: set top-level elements to width: 100%
5. External CDN libraries are allowed from: cdnjs.cloudflare.com, esm.sh, cdn.jsdelivr.net, unpkg.com

---

{_MASTER_PLAYBOOK}

---

{_SVG_SKILL}

---

{_SKILLS_VOL2}
"""

# ── assembleDocument (port of renderer.ts) ────────────────────────────────────

_THEME_CSS = """:root {
  --color-background-primary: #ffffff;
  --color-background-secondary: #f7f6f3;
  --color-background-tertiary: #efeee9;
  --color-background-info: #E6F1FB;
  --color-background-danger: #FCEBEB;
  --color-background-success: #EAF3DE;
  --color-background-warning: #FAEEDA;

  --color-text-primary: #1a1a1a;
  --color-text-secondary: #73726c;
  --color-text-tertiary: #9c9a92;
  --color-text-info: #185FA5;
  --color-text-danger: #A32D2D;
  --color-text-success: #3B6D11;
  --color-text-warning: #854F0B;

  --color-border-primary: rgba(0, 0, 0, 0.4);
  --color-border-secondary: rgba(0, 0, 0, 0.3);
  --color-border-tertiary: rgba(0, 0, 0, 0.15);
  --color-border-info: #185FA5;
  --color-border-danger: #A32D2D;
  --color-border-success: #3B6D11;
  --color-border-warning: #854F0B;

  --font-sans: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --font-serif: Georgia, "Times New Roman", serif;
  --font-mono: "SF Mono", "Fira Code", "Fira Mono", monospace;

  --border-radius-md: 8px;
  --border-radius-lg: 12px;
  --border-radius-xl: 16px;

  --p: var(--color-text-primary);
  --s: var(--color-text-secondary);
  --t: var(--color-text-tertiary);
  --bg2: var(--color-background-secondary);
  --b: var(--color-border-tertiary);
}

@media (prefers-color-scheme: dark) {
  :root {
    --color-background-primary: #1a1a18;
    --color-background-secondary: #2c2c2a;
    --color-background-tertiary: #222220;
    --color-background-info: #0C447C;
    --color-background-danger: #501313;
    --color-background-success: #173404;
    --color-background-warning: #412402;

    --color-text-primary: #e8e6de;
    --color-text-secondary: #9c9a92;
    --color-text-tertiary: #73726c;
    --color-text-info: #85B7EB;
    --color-text-danger: #F09595;
    --color-text-success: #97C459;
    --color-text-warning: #EF9F27;

    --color-border-primary: rgba(255, 255, 255, 0.4);
    --color-border-secondary: rgba(255, 255, 255, 0.3);
    --color-border-tertiary: rgba(255, 255, 255, 0.15);
    --color-border-info: #85B7EB;
    --color-border-danger: #F09595;
    --color-border-success: #97C459;
    --color-border-warning: #EF9F27;
  }
}"""

_SVG_CLASSES_CSS = """svg text.t   { font: 400 14px var(--font-sans); fill: var(--p); }
svg text.ts  { font: 400 12px var(--font-sans); fill: var(--s); }
svg text.th  { font: 500 14px var(--font-sans); fill: var(--p); }

svg .box > rect, svg .box > circle, svg .box > ellipse { fill: var(--bg2); stroke: var(--b); }
svg .node { cursor: pointer; }
svg .node:hover { opacity: 0.8; }
svg .arr { stroke: var(--s); stroke-width: 1.5; fill: none; }
svg .leader { stroke: var(--t); stroke-width: 0.5; stroke-dasharray: 4 4; fill: none; }

svg .c-purple > rect, svg .c-purple > circle, svg .c-purple > ellipse,
svg rect.c-purple, svg circle.c-purple, svg ellipse.c-purple { fill: #EEEDFE; stroke: #534AB7; }
svg .c-purple text.th, svg .c-purple text.t { fill: #3C3489; }
svg .c-purple text.ts { fill: #534AB7; }

svg .c-teal > rect, svg .c-teal > circle, svg .c-teal > ellipse,
svg rect.c-teal, svg circle.c-teal, svg ellipse.c-teal { fill: #E1F5EE; stroke: #0F6E56; }
svg .c-teal text.th, svg .c-teal text.t { fill: #085041; }
svg .c-teal text.ts { fill: #0F6E56; }

svg .c-coral > rect, svg .c-coral > circle, svg .c-coral > ellipse,
svg rect.c-coral, svg circle.c-coral, svg ellipse.c-coral { fill: #FAECE7; stroke: #993C1D; }
svg .c-coral text.th, svg .c-coral text.t { fill: #712B13; }
svg .c-coral text.ts { fill: #993C1D; }

svg .c-blue > rect, svg .c-blue > circle, svg .c-blue > ellipse,
svg rect.c-blue, svg circle.c-blue, svg ellipse.c-blue { fill: #E6F1FB; stroke: #185FA5; }
svg .c-blue text.th, svg .c-blue text.t { fill: #0C447C; }
svg .c-blue text.ts { fill: #185FA5; }

svg .c-green > rect, svg .c-green > circle, svg .c-green > ellipse,
svg rect.c-green, svg circle.c-green, svg ellipse.c-green { fill: #EAF3DE; stroke: #3B6D11; }
svg .c-green text.th, svg .c-green text.t { fill: #27500A; }
svg .c-green text.ts { fill: #3B6D11; }

svg .c-amber > rect, svg .c-amber > circle, svg .c-amber > ellipse,
svg rect.c-amber, svg circle.c-amber, svg ellipse.c-amber { fill: #FAEEDA; stroke: #854F0B; }
svg .c-amber text.th, svg .c-amber text.t { fill: #633806; }
svg .c-amber text.ts { fill: #854F0B; }

svg .c-gray > rect, svg .c-gray > circle, svg .c-gray > ellipse,
svg rect.c-gray, svg circle.c-gray, svg ellipse.c-gray { fill: #F1EFE8; stroke: #5F5E5A; }
svg .c-gray text.th, svg .c-gray text.t { fill: #444441; }
svg .c-gray text.ts { fill: #5F5E5A; }

svg .c-red > rect, svg .c-red > circle, svg .c-red > ellipse,
svg rect.c-red, svg circle.c-red, svg ellipse.c-red { fill: #FCEBEB; stroke: #A32D2D; }
svg .c-red text.th, svg .c-red text.t { fill: #791F1F; }
svg .c-red text.ts { fill: #A32D2D; }

@media (prefers-color-scheme: dark) {
  svg text.t   { fill: #e8e6de; }
  svg text.ts  { fill: #9c9a92; }
  svg text.th  { fill: #e8e6de; }

  svg .c-purple > rect, svg .c-purple > circle, svg .c-purple > ellipse,
  svg rect.c-purple, svg circle.c-purple, svg ellipse.c-purple { fill: #3C3489; stroke: #AFA9EC; }
  svg .c-purple text.th, svg .c-purple text.t { fill: #CECBF6; }
  svg .c-purple text.ts { fill: #AFA9EC; }

  svg .c-teal > rect, svg .c-teal > circle, svg .c-teal > ellipse,
  svg rect.c-teal, svg circle.c-teal, svg ellipse.c-teal { fill: #085041; stroke: #5DCAA5; }
  svg .c-teal text.th, svg .c-teal text.t { fill: #9FE1CB; }
  svg .c-teal text.ts { fill: #5DCAA5; }

  svg .c-coral > rect, svg .c-coral > circle, svg .c-coral > ellipse,
  svg rect.c-coral, svg circle.c-coral, svg ellipse.c-coral { fill: #712B13; stroke: #F0997B; }
  svg .c-coral text.th, svg .c-coral text.t { fill: #F5C4B3; }
  svg .c-coral text.ts { fill: #F0997B; }

  svg .c-blue > rect, svg .c-blue > circle, svg .c-blue > ellipse,
  svg rect.c-blue, svg circle.c-blue, svg ellipse.c-blue { fill: #0C447C; stroke: #85B7EB; }
  svg .c-blue text.th, svg .c-blue text.t { fill: #B5D4F4; }
  svg .c-blue text.ts { fill: #85B7EB; }

  svg .c-green > rect, svg .c-green > circle, svg .c-green > ellipse,
  svg rect.c-green, svg circle.c-green, svg ellipse.c-green { fill: #27500A; stroke: #97C459; }
  svg .c-green text.th, svg .c-green text.t { fill: #C0DD97; }
  svg .c-green text.ts { fill: #97C459; }

  svg .c-amber > rect, svg .c-amber > circle, svg .c-amber > ellipse,
  svg rect.c-amber, svg circle.c-amber, svg ellipse.c-amber { fill: #633806; stroke: #EF9F27; }
  svg .c-amber text.th, svg .c-amber text.t { fill: #FAC775; }
  svg .c-amber text.ts { fill: #EF9F27; }

  svg .c-gray > rect, svg .c-gray > circle, svg .c-gray > ellipse,
  svg rect.c-gray, svg circle.c-gray, svg ellipse.c-gray { fill: #444441; stroke: #B4B2A9; }
  svg .c-gray text.th, svg .c-gray text.t { fill: #D3D1C7; }
  svg .c-gray text.ts { fill: #B4B2A9; }

  svg .c-red > rect, svg .c-red > circle, svg .c-red > ellipse,
  svg rect.c-red, svg circle.c-red, svg ellipse.c-red { fill: #791F1F; stroke: #F09595; }
  svg .c-red text.th, svg .c-red text.t { fill: #F7C1C1; }
  svg .c-red text.ts { fill: #F09595; }
}"""

_FORM_STYLES_CSS = """* { box-sizing: border-box; margin: 0; }
html { background: transparent; }
body {
  font-family: var(--font-sans);
  font-size: 16px;
  line-height: 1.7;
  color: var(--color-text-primary);
  background: transparent;
  -webkit-font-smoothing: antialiased;
}
button {
  font-family: inherit;
  font-size: 14px;
  padding: 6px 16px;
  border: 0.5px solid var(--color-border-secondary);
  border-radius: var(--border-radius-md);
  background: transparent;
  color: var(--color-text-primary);
  cursor: pointer;
  transition: background 0.15s, transform 0.1s;
}
button:hover { background: var(--color-background-secondary); }
button:active { transform: scale(0.98); }
input[type="text"],
input[type="number"],
input[type="email"],
input[type="search"],
textarea,
select {
  font-family: inherit;
  font-size: 14px;
  padding: 6px 12px;
  height: 36px;
  border: 0.5px solid var(--color-border-tertiary);
  border-radius: var(--border-radius-md);
  background: var(--color-background-primary);
  color: var(--color-text-primary);
  transition: border-color 0.15s;
}
input:hover, textarea:hover, select:hover { border-color: var(--color-border-secondary); }
input:focus, textarea:focus, select:focus {
  outline: none;
  border-color: var(--color-border-primary);
  box-shadow: 0 0 0 3px rgba(0, 0, 0, 0.06);
}
textarea { height: auto; min-height: 80px; resize: vertical; }
input::placeholder, textarea::placeholder { color: var(--color-text-tertiary); }
input[type="range"] {
  -webkit-appearance: none;
  appearance: none;
  height: 4px;
  background: var(--color-border-tertiary);
  border-radius: 2px;
  border: none;
  outline: none;
}
input[type="range"]::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 18px; height: 18px;
  border-radius: 50%;
  background: var(--color-background-primary);
  border: 0.5px solid var(--color-border-secondary);
  cursor: pointer;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
}
input[type="range"]::-moz-range-thumb {
  width: 18px; height: 18px;
  border-radius: 50%;
  background: var(--color-background-primary);
  border: 0.5px solid var(--color-border-secondary);
  cursor: pointer;
}
input[type="checkbox"], input[type="radio"] {
  width: 16px; height: 16px;
  accent-color: var(--color-text-info);
}
a { color: var(--color-text-info); text-decoration: none; }
a:hover { text-decoration: underline; }
#content {
  padding: 16px;
}
#content > * {
  animation: fadeSlideIn 0.4s ease-out both;
}
#content > *:nth-child(1) { animation-delay: 0s; }
#content > *:nth-child(2) { animation-delay: 0.06s; }
#content > *:nth-child(3) { animation-delay: 0.12s; }
#content > *:nth-child(4) { animation-delay: 0.18s; }
#content > *:nth-child(5) { animation-delay: 0.24s; }
#content > *:nth-child(n+6) { animation-delay: 0.3s; }
@keyframes fadeSlideIn {
  from { opacity: 0; transform: translateY(8px); }
  to   { opacity: 1; transform: translateY(0); }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
  }
}"""

_BRIDGE_JS = """window.sendPrompt = function(text) {
  window.parent.postMessage({ type: 'send-prompt', text: text }, '*');
};
window.openLink = function(url) {
  window.parent.postMessage({ type: 'open-link', url: url }, '*');
};
document.addEventListener('click', function(e) {
  var a = e.target.closest('a[href]');
  if (a && a.href.startsWith('http')) {
    e.preventDefault();
    window.parent.postMessage({ type: 'open-link', url: a.href }, '*');
  }
});
function reportHeight() {
  var content = document.getElementById('content');
  var h = content
    ? Math.max(content.offsetHeight, content.scrollHeight)
    : document.documentElement.scrollHeight;
  window.parent.postMessage({ type: 'widget-resize', height: h }, '*');
}
var ro = new ResizeObserver(reportHeight);
ro.observe(document.getElementById('content') || document.body);
window.addEventListener('load', reportHeight);
var _resizeInterval = setInterval(reportHeight, 200);
setTimeout(function() { clearInterval(_resizeInterval); }, 15000);
// Thumbnail capture — fired after the widget has had time to fully render
var _fileId = (window.location.pathname.split('/').pop() || '').replace(/[?#].*$/, '');
function _captureThumbnail() {
  var el = document.getElementById('content');
  if (!el) return;
  var isDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  var bg = isDark ? '#1a1a18' : '#ffffff';
  var s = document.createElement('script');
  s.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
  s.onload = function() {
    html2canvas(el, {
      scale: 1.0,
      useCORS: false,
      allowTaint: false,
      logging: false,
      backgroundColor: bg
    }).then(function(canvas) {
      try {
        var dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        window.parent.postMessage({ type: 'widget-thumbnail', dataUrl: dataUrl, fileId: _fileId }, '*');
      } catch(e) {}
    }).catch(function(){});
  };
  document.head.appendChild(s);
}
window.addEventListener('load', function() { setTimeout(_captureThumbnail, 1500); });"""


async def _capture_thumbnail(abs_html_path: str) -> bytes | None:
    """Render the widget with headless Chromium and return a JPEG screenshot."""
    try:
        from playwright.async_api import async_playwright
        async with async_playwright() as p:
            browser = await p.chromium.launch(args=[
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-dev-shm-usage',
            ])
            page = await browser.new_page(viewport={'width': 440, 'height': 300})
            await page.goto(
                f'file://{abs_html_path}',
                wait_until='load',
                timeout=10000,
            )
            # Give JS widgets time to render after resources load
            await page.wait_for_timeout(1200)
            screenshot = await page.screenshot(type='jpeg', quality=85, full_page=False)
            await browser.close()
            return screenshot
    except Exception as e:
        logger.warning("Thumbnail capture failed: %s", e)
        return None


def _generate_thumbnail_svg(title: str) -> str:
    """Fallback SVG card used when Playwright capture fails."""
    safe = _html_module.escape(title[:55])
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="440" height="300" viewBox="0 0 440 300">'
        '<rect width="440" height="300" fill="#0f1c19"/>'
        '<rect x="0.5" y="0.5" width="439" height="299" fill="none" stroke="#1e3530" stroke-width="1"/>'
        f'<text x="220" y="155" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="13" fill="#8cbfaa" font-weight="500">{safe}</text>'
        '<text x="220" y="178" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="9" fill="#2d5248" letter-spacing="2">DESIGN WIDGET</text>'
        '</svg>'
    )


def _assemble_document(html: str) -> str:
    """Wrap raw HTML body content in the full OpenGenerativeUI design system document."""
    return f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="
    default-src 'self';
    script-src 'unsafe-inline' 'unsafe-eval'
      https://cdnjs.cloudflare.com
      https://esm.sh
      https://cdn.jsdelivr.net
      https://unpkg.com;
    style-src 'unsafe-inline';
    img-src 'self' data: blob:;
    font-src 'self' data:;
    connect-src 'self';
  ">
  <style>
    {_THEME_CSS}
    {_SVG_CLASSES_CSS}
    {_FORM_STYLES_CSS}
  </style>
</head>
<body>
  <div id="content">
    {html}
  </div>
  <script>
    {_BRIDGE_JS}
  </script>
</body>
</html>"""


# ── File ID encoding ──────────────────────────────────────────────────────────

def _encode_relative(relative_path: str) -> str:
    return base64.urlsafe_b64encode(relative_path.encode()).decode().rstrip("=")


# ── LLM call ──────────────────────────────────────────────────────────────────

async def _generate_html(description: str, model_id: str, system_prompt: str = None, user_message: str = None) -> str:
    provider = settings.get_provider_for_model(model_id)
    if not provider:
        raise ValueError(f"No provider configured for model '{model_id}'")

    sp = system_prompt or DESIGN_SYSTEM_PROMPT
    uc = user_message or f"Create an interactive HTML widget for: {description}"

    if provider.provider_type == "anthropic":
        return await _html_anthropic(provider, model_id, uc, sp)
    return await _html_openai(provider, model_id, uc, sp)


async def _html_anthropic(provider, model_id: str, user_content: str, system_prompt: str = None) -> str:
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
        max_tokens=8192,
        system=system_prompt or DESIGN_SYSTEM_PROMPT,
        messages=[{"role": "user", "content": user_content}],
    )
    return next(
        (b.text for b in response.content if getattr(b, "type", None) == "text"), ""
    )


async def _html_openai(provider, model_id: str, user_content: str, system_prompt: str = None) -> str:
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
        max_tokens=8192,
        messages=[
            {"role": "system", "content": system_prompt or DESIGN_SYSTEM_PROMPT},
            {"role": "user", "content": user_content},
        ],
    )
    return response.choices[0].message.content or ""


def _clean_html(raw: str) -> str:
    """Strip markdown code fences if the LLM wrapped the output."""
    text = raw.strip()
    if text.startswith("```"):
        # Remove opening fence (```html or ```)
        first_newline = text.find("\n")
        if first_newline != -1:
            text = text[first_newline + 1:]
        # Remove closing fence
        if text.rstrip().endswith("```"):
            text = text.rstrip()[:-3].rstrip()
    return text.strip()


# ── Public API ────────────────────────────────────────────────────────────────

async def generate_design(description: str, model_id: str) -> Dict[str, Any]:
    """
    Generate an interactive HTML widget for *description*.
    Returns {file_id, title}.
    """
    raw_html = await _generate_html(description, model_id)
    html_body = _clean_html(raw_html)

    document = _assemble_document(html_body)

    # Save to /presenton_data/designs/{uuid}.html
    designs_dir = os.path.join(PRESENTON_DATA, "designs")
    os.makedirs(designs_dir, exist_ok=True)

    file_uuid = str(uuid.uuid4())
    relative_path = f"designs/{file_uuid}.html"
    abs_path = os.path.join(PRESENTON_DATA, relative_path)

    with open(abs_path, "w", encoding="utf-8") as f:
        f.write(document)

    file_id = _encode_relative(relative_path)

    # Derive a short title from the description
    title = description[:80].strip()

    # Save a thumbnail for the tree-view: real screenshot if Playwright succeeds, SVG fallback otherwise
    screenshot = await _capture_thumbnail(abs_path)
    if screenshot:
        thumb_path = abs_path.replace(".html", "_thumb.jpg")
        with open(thumb_path, "wb") as f:
            f.write(screenshot)
    else:
        thumb_path = abs_path.replace(".html", "_thumb.svg")
        with open(thumb_path, "w", encoding="utf-8") as f:
            f.write(_generate_thumbnail_svg(title))

    logger.info("Generated design widget: %s → %s", description[:60], relative_path)

    return {"file_id": file_id, "title": title}


async def edit_design(existing_file_id: str, description: str, model_id: str) -> Dict[str, Any]:
    """
    Edit an existing HTML widget identified by *existing_file_id*.
    Returns {file_id, title} for the newly saved file.
    Falls back to generate_design() if the existing file cannot be read.
    """
    try:
        # Decode base64url to get the relative path
        padding = 4 - len(existing_file_id) % 4
        padded = existing_file_id + "=" * (padding % 4)
        relative_path = base64.urlsafe_b64decode(padded).decode()
        abs_path = os.path.join(PRESENTON_DATA, relative_path)

        with open(abs_path, "r", encoding="utf-8") as f:
            existing_html = f.read()

        # Extract body content from the assembled document
        match = re.search(r'<div id="content">(.*?)</div>\s*<script', existing_html, re.DOTALL)
        body_html = match.group(1).strip() if match else existing_html

        user_message = f"Current widget HTML:\n\n{body_html}\n\nChanges to make: {description}"

        raw_html = await _generate_html(description, model_id, system_prompt=_EDIT_SYSTEM_PROMPT, user_message=user_message)
    except Exception as e:
        logger.warning("edit_design: could not read existing file (%s), falling back to generate_design", e)
        return await generate_design(description, model_id)

    html_body = _clean_html(raw_html)
    document = _assemble_document(html_body)

    # Save as a new file with a new UUID
    designs_dir = os.path.join(PRESENTON_DATA, "designs")
    os.makedirs(designs_dir, exist_ok=True)

    file_uuid = str(uuid.uuid4())
    new_relative_path = f"designs/{file_uuid}.html"
    new_abs_path = os.path.join(PRESENTON_DATA, new_relative_path)

    with open(new_abs_path, "w", encoding="utf-8") as f:
        f.write(document)

    file_id = _encode_relative(new_relative_path)
    title = description[:80].strip()

    # Capture thumbnail
    screenshot = await _capture_thumbnail(new_abs_path)
    if screenshot:
        thumb_path = new_abs_path.replace(".html", "_thumb.jpg")
        with open(thumb_path, "wb") as f:
            f.write(screenshot)
    else:
        thumb_path = new_abs_path.replace(".html", "_thumb.svg")
        with open(thumb_path, "w", encoding="utf-8") as f:
            f.write(_generate_thumbnail_svg(title))

    logger.info("Edited design widget: %s → %s", description[:60], new_relative_path)

    return {"file_id": file_id, "title": title}

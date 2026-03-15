"""
Tool implementations for LLM function calling.

Available tools:
  - web_search:     DuckDuckGo search (no API key required)
  - fetch_url:      HTTP fetch + HTML → readable text
  - generate_image: OpenAI-compatible images API (optional, requires IMAGE_PROVIDER_* config)
"""
import asyncio
import logging
import re
from functools import partial
from typing import Any, Dict, List, Optional

import httpx

logger = logging.getLogger(__name__)

URL_PATTERN = re.compile(r'https?://[^\s\'"<>)\]]+')


def extract_urls(text: str) -> List[str]:
    return list(dict.fromkeys(URL_PATTERN.findall(text)))  # deduplicated, order-preserved


# ── Web search ─────────────────────────────────────────────────────────────────

def _sync_search(query: str, max_results: int) -> List[Dict]:
    try:
        from duckduckgo_search import DDGS
        with DDGS() as ddgs:
            return list(ddgs.text(query, max_results=max_results))
    except Exception as e:
        logger.warning("DuckDuckGo search failed for '%s': %s", query, e)
        return []


async def web_search(query: str, max_results: int = 6) -> List[Dict]:
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(None, partial(_sync_search, query, max_results))


def format_search_results(results: List[Dict], query: str) -> str:
    if not results:
        return f"No web results found for: {query}"
    lines = [f"Web search results for: {query}\n"]
    for i, r in enumerate(results, 1):
        lines.append(f"[{i}] {r.get('title', 'Untitled')}")
        lines.append(f"    URL: {r.get('href', '')}")
        body = r.get('body', '').replace('\n', ' ')[:280]
        lines.append(f"    {body}")
        lines.append("")
    return "\n".join(lines)


# ── URL fetching ───────────────────────────────────────────────────────────────

_BROWSER_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.5",
}


async def _do_fetch(url: str, verify_ssl: bool) -> httpx.Response:
    async with httpx.AsyncClient(
        timeout=20,
        follow_redirects=True,
        verify=verify_ssl,
        headers=_BROWSER_HEADERS,
    ) as client:
        return await client.get(url)


async def fetch_url(url: str, max_chars: int = 12000) -> str:
    import html2text as _html2text

    # Attempt 1: with SSL verification. Attempt 2: without (handles expired/self-signed certs
    # or CA bundle gaps inside Docker). This is acceptable for a local, user-directed tool.
    response = None
    last_error: Exception | None = None
    for verify in (True, False):
        try:
            response = await _do_fetch(url, verify_ssl=verify)
            response.raise_for_status()
            break
        except Exception as e:
            last_error = e
            # Retry without SSL verification if this looks like an SSL/connection issue
            # (httpx wraps SSL errors inside ConnectError; check the message to be sure)
            err_str = str(e).lower()
            is_ssl_like = any(kw in err_str for kw in ("ssl", "certificate", "tls", "handshake", "connect"))
            if verify and is_ssl_like:
                logger.warning("fetch_url connection/SSL error for %s, retrying without SSL verification: %s", url, e)
                continue
            break

    if response is None:
        logger.warning("fetch_url failed for %s: %s", url, last_error)
        return f"Could not fetch {url} — network or SSL error: {last_error}"

    content_type = response.headers.get("content-type", "")
    if "html" in content_type:
        h = _html2text.HTML2Text()
        h.ignore_links = False
        h.ignore_images = True
        h.body_width = 0
        text = h.handle(response.text)
    else:
        text = response.text

    text = text[:max_chars].strip()
    word_count = len(text.split())

    if word_count < 30:
        logger.warning("fetch_url returned very little content for %s (%d words) — page may need JS", url, word_count)
        return (
            f"[Only {word_count} words extracted from {url}. "
            "The page likely requires JavaScript or has bot-protection. "
            f"Partial content: {text}]"
        )

    return text


# ── Image generation ───────────────────────────────────────────────────────────

async def generate_image(
    prompt: str,
    base_url: str,
    api_key: str,
    model: str = "dall-e-3",
) -> str:
    """Returns an image URL or base64 data URI on success, error string on failure."""
    try:
        from openai import AsyncOpenAI
        client = AsyncOpenAI(base_url=base_url, api_key=api_key)
        response = await client.images.generate(
            model=model,
            prompt=prompt,
            n=1,
            size="1024x1024",
        )
        item = response.data[0]
        if item.url:
            return item.url
        if item.b64_json:
            return f"data:image/png;base64,{item.b64_json}"
        return "Image generation returned no data"
    except Exception as e:
        logger.error("Image generation failed: %s", e)
        return f"Image generation failed: {e}"


# ── Tool definitions ───────────────────────────────────────────────────────────

_BASE_TOOLS = [
    {
        "name": "web_search",
        "description": (
            "Search the web for current information, news, recent events, and facts. "
            "Use this when you need up-to-date information beyond your training data, "
            "or when the user asks about current events. "
            "Always cite sources using the URLs from results."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "query": {
                    "type": "string",
                    "description": "Specific, concise search query.",
                },
            },
            "required": ["query"],
        },
    },
    {
        "name": "fetch_url",
        "description": (
            "Fetch and read the full text content of a URL. "
            "Use this to read web pages, articles, or documentation the user has linked to, "
            "or when search results mention a page you need to read in full."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "url": {
                    "type": "string",
                    "description": "Full URL starting with http:// or https://",
                },
            },
            "required": ["url"],
        },
    },
]

_IMAGE_TOOL = {
    "name": "generate_image",
    "description": (
        "Generate an image from a text description. "
        "Use this when the user asks you to create, draw, illustrate, or generate a visual."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "prompt": {
                "type": "string",
                "description": "Detailed, vivid description of the image to generate.",
            },
        },
        "required": ["prompt"],
    },
}


def get_openai_tools(include_image: bool = False) -> List[Dict]:
    tools = list(_BASE_TOOLS)
    if include_image:
        tools.append(_IMAGE_TOOL)
    return [{"type": "function", "function": t} for t in tools]


def get_anthropic_tools(include_image: bool = False) -> List[Dict]:
    tools = list(_BASE_TOOLS)
    if include_image:
        tools.append(_IMAGE_TOOL)
    return [
        {"name": t["name"], "description": t["description"], "input_schema": t["parameters"]}
        for t in tools
    ]


async def execute_tool(
    tool_name: str,
    tool_input: Dict[str, Any],
    image_config: Optional[Dict] = None,
) -> str:
    if tool_name == "web_search":
        results = await web_search(tool_input.get("query", ""))
        return format_search_results(results, tool_input.get("query", ""))

    if tool_name == "fetch_url":
        return await fetch_url(tool_input.get("url", ""))

    if tool_name == "generate_image":
        if not image_config:
            return "Image generation is not configured on this server."
        url = await generate_image(
            prompt=tool_input.get("prompt", ""),
            base_url=image_config["base_url"],
            api_key=image_config["api_key"],
            model=image_config.get("model", "dall-e-3"),
        )
        prompt_short = tool_input.get("prompt", "Generated image")[:100]
        return (
            f"Image generated successfully.\n"
            f"Include this markdown in your response exactly:\n"
            f"![{prompt_short}]({url})"
        )

    return f"Unknown tool: {tool_name}"


# ── Human-readable labels ──────────────────────────────────────────────────────

def tool_label(tool_name: str, tool_input: Dict) -> str:
    if tool_name == "web_search":
        return f'Searching: "{tool_input.get("query", "")}"'
    if tool_name == "fetch_url":
        url = tool_input.get("url", "")
        return f"Reading: {url[:70]}"
    if tool_name == "generate_image":
        return f'Generating image: "{tool_input.get("prompt", "")[:50]}"'
    if tool_name == "deep_research":
        return f'Researching: "{tool_input.get("topic", "")[:60]}"'
    return f"Using {tool_name}"


def tool_summary(tool_name: str, result: str) -> str:
    wc = len(result.split())
    if tool_name == "web_search":
        n = result.count("\n[")
        return f"Found {n} results"
    if tool_name == "fetch_url":
        return f"Read {wc} words"
    if tool_name == "generate_image":
        return "Image generated"
    if tool_name == "deep_research":
        return f"Research complete ({wc} words)"
    return f"Done"

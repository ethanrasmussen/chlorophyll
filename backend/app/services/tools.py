"""
Tool implementations for LLM function calling.

Available tools:
  - web_search:     DuckDuckGo lite scrape via httpx (no API key required)
  - fetch_url:      HTTP fetch + HTML → readable text
  - generate_image: OpenAI-compatible images API (optional, requires IMAGE_PROVIDER_* config)
"""
import asyncio
import logging
import re
from typing import Any, Dict, List, Optional

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

URL_PATTERN = re.compile(r'https?://[^\s\'"<>)\]]+')


def extract_urls(text: str) -> List[str]:
    return list(dict.fromkeys(URL_PATTERN.findall(text)))


_BROWSER_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.5",
}


# ── Web search ─────────────────────────────────────────────────────────────────

async def web_search(query: str, max_results: int = 6) -> List[Dict]:
    """Route to the configured search provider."""
    provider = settings.SEARCH_PROVIDER.lower()
    if provider == "brave" and settings.SEARCH_API_KEY:
        return await _brave_search(query, max_results)
    return await _duckduckgo_search(query, max_results)


async def _brave_search(query: str, max_results: int) -> List[Dict]:
    """Search via the Brave Search API."""
    url = "https://api.search.brave.com/res/v1/web/search"
    headers = {
        "Accept": "application/json",
        "Accept-Encoding": "gzip",
        "X-Subscription-Token": settings.SEARCH_API_KEY,
    }
    params = {"q": query, "count": min(max_results, 20)}

    try:
        async with httpx.AsyncClient(timeout=15, follow_redirects=True) as client:
            resp = await client.get(url, headers=headers, params=params)
            resp.raise_for_status()
            data = resp.json()

        results = []
        for item in data.get("web", {}).get("results", []):
            results.append({
                "title": item.get("title", ""),
                "href": item.get("url", ""),
                "body": item.get("description", ""),
            })
        return results

    except Exception as e:
        logger.warning("Brave search failed for '%s': %s", query, e)
        return []


async def _duckduckgo_search(query: str, max_results: int) -> List[Dict]:
    """Search DuckDuckGo via the lite HTML endpoint (no API key required)."""
    url = "https://lite.duckduckgo.com/lite/"
    headers = {
        **_BROWSER_HEADERS,
        "Content-Type": "application/x-www-form-urlencoded",
        "Referer": "https://lite.duckduckgo.com/",
    }

    for verify in (True, False):
        try:
            async with httpx.AsyncClient(
                verify=verify,
                timeout=15,
                follow_redirects=True,
                headers=headers,
            ) as client:
                resp = await client.post(url, data={"q": query, "kl": "us-en"})
                resp.raise_for_status()

            results = _parse_ddg_lite(resp.text, max_results)
            if results:
                return results
            logger.debug("DDG lite returned 0 results for '%s'", query)
            return []

        except Exception as e:
            err = str(e).lower()
            is_ssl_like = any(kw in err for kw in ("ssl", "certificate", "tls", "connect"))
            if verify and is_ssl_like:
                logger.warning("DDG search SSL error, retrying without verification: %s", e)
                continue
            logger.warning("DDG search failed for '%s': %s", query, e)
            break

    return []


def _parse_ddg_lite(html_text: str, max_results: int) -> List[Dict]:
    """Parse results out of DuckDuckGo's lite HTML response."""
    try:
        from bs4 import BeautifulSoup
    except ImportError:
        return []

    soup = BeautifulSoup(html_text, "html.parser")
    results: List[Dict] = []

    for a_tag in soup.find_all("a", class_="result-link"):
        title = a_tag.get_text(strip=True)
        href = a_tag.get("href", "")
        if not href:
            continue

        snippet = ""
        title_row = a_tag.find_parent("tr")
        if title_row:
            snippet_row = title_row.find_next_sibling("tr")
            if snippet_row:
                td = snippet_row.find("td", class_="result-snippet")
                if td:
                    snippet = td.get_text(strip=True)

        results.append({"title": title, "href": href, "body": snippet})
        if len(results) >= max_results:
            break

    return results


def format_search_results(results: List[Dict], query: str) -> str:
    if not results:
        return f"Web search returned no results for: {query}"
    lines = [f"Web search results for: {query}\n"]
    for i, r in enumerate(results, 1):
        lines.append(f"[{i}] {r.get('title', 'Untitled')}")
        lines.append(f"    URL: {r.get('href', '')}")
        body = r.get("body", "").replace("\n", " ")[:280]
        lines.append(f"    {body}")
        lines.append("")
    return "\n".join(lines)


# ── URL fetching ───────────────────────────────────────────────────────────────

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

    response = None
    last_error: Exception | None = None
    for verify in (True, False):
        try:
            response = await _do_fetch(url, verify_ssl=verify)
            response.raise_for_status()
            break
        except Exception as e:
            last_error = e
            err = str(e).lower()
            if verify and any(kw in err for kw in ("ssl", "certificate", "tls", "connect")):
                logger.warning("fetch_url SSL error for %s, retrying: %s", url, e)
                continue
            break

    if response is None:
        return f"Could not fetch {url} — network/SSL error: {last_error}"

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
        logger.warning("fetch_url: only %d words from %s (may need JS)", word_count, url)
        return (
            f"[Only {word_count} words extracted from {url}. "
            "The page may require JavaScript or have bot-protection. "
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
    try:
        from openai import AsyncOpenAI
        client = AsyncOpenAI(base_url=base_url, api_key=api_key)
        response = await client.images.generate(
            model=model, prompt=prompt, n=1, size="1024x1024",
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
            "Search the web for current information, news, facts, and data. "
            "Use this when you need up-to-date information beyond your training data. "
            "Always cite sources using the URLs from results."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Specific, concise search query."},
            },
            "required": ["query"],
        },
    },
    {
        "name": "fetch_url",
        "description": (
            "Fetch and read the full text content of a URL. "
            "Use this to read articles, documentation, or any web page."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "url": {"type": "string", "description": "Full URL starting with http:// or https://"},
            },
            "required": ["url"],
        },
    },
]

_IMAGE_TOOL = {
    "name": "generate_image",
    "description": (
        "Generate an image from a text description. "
        "Use this when the user asks you to create, draw, or generate an image."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "prompt": {"type": "string", "description": "Detailed description of the image to generate."},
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
            f"Include this markdown in your response:\n"
            f"![{prompt_short}]({url})"
        )
    return f"Unknown tool: {tool_name}"


def tool_label(tool_name: str, tool_input: Dict) -> str:
    if tool_name == "web_search":
        return f'Searching: "{tool_input.get("query", "")}"'
    if tool_name == "fetch_url":
        return f"Reading: {tool_input.get('url', '')[:70]}"
    if tool_name == "generate_image":
        return f'Generating image: "{tool_input.get("prompt", "")[:50]}"'
    if tool_name == "deep_research":
        return f'Researching: "{tool_input.get("topic", "")[:60]}"'
    return f"Using {tool_name}"


def tool_summary(tool_name: str, result: str) -> str:
    wc = len(result.split())
    if tool_name == "web_search":
        n = result.count("\n[")
        return f"Found {n} result{'s' if n != 1 else ''}"
    if tool_name == "fetch_url":
        return f"Read {wc} words"
    if tool_name == "generate_image":
        return "Image generated"
    if tool_name == "deep_research":
        return f"Research complete ({wc} words)"
    return "Done"

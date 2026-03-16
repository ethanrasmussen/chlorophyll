"""
Deep research service: runs parallel searches, fetches key URLs,
and compiles a structured research context for the LLM.
"""
import asyncio
import logging
from typing import List

from app.services.tools import web_search, fetch_url

logger = logging.getLogger(__name__)

RESEARCH_SYSTEM_PROMPT = """\
The user has requested deep research mode. Follow these guidelines:

- If the research context below contains web search results, use them and cite sources \
inline as [Title](URL). End with a "Sources" section.
- If the research context is empty or searches returned no results (e.g. due to network \
limitations), draw on your training data to give the most accurate, detailed answer possible. \
Clearly note that the information comes from your training data rather than live sources.
- Either way, be thorough, well-structured, and use clear headings.
- Never apologise for missing sources — just give the best answer you can with what is available.
"""


async def deep_research(topic: str) -> str:
    """
    Run 4 parallel searches and fetch the top 4 unique URLs.
    Returns a compiled research context string.
    """
    queries = [
        topic,
        f"{topic} overview",
        f"{topic} latest developments",
        f"{topic} key facts",
    ]

    logger.info("Deep research: running %d searches for '%s'", len(queries), topic[:80])

    # Stagger searches slightly to avoid rate-limiting (0.5 s apart)
    async def staggered_search(q: str, delay: float) -> List:
        if delay:
            await asyncio.sleep(delay)
        return await web_search(q, max_results=4)

    search_batches = await asyncio.gather(
        *[staggered_search(q, i * 0.5) for i, q in enumerate(queries)],
        return_exceptions=True,
    )

    # Collect unique URLs
    seen_urls: set = set()
    all_results: List[tuple] = []
    top_urls: List[str] = []

    for i, results in enumerate(search_batches):
        if isinstance(results, Exception):
            logger.warning("Search %d failed: %s", i, results)
            continue
        all_results.append((queries[i], results))
        for r in results[:3]:
            href = r.get("href", "")
            if href and href not in seen_urls:
                seen_urls.add(href)
                top_urls.append(href)

    # Fetch top URLs in parallel (max 4)
    urls_to_fetch = top_urls[:4]
    url_contents = await asyncio.gather(
        *[fetch_url(url) for url in urls_to_fetch],
        return_exceptions=True,
    )

    # Compile context
    parts: List[str] = [f"# Research Context: {topic}\n"]

    for query, results in all_results:
        if not results:
            continue
        parts.append(f"## Search: {query}")
        for r in results[:4]:
            title = r.get("title", "Untitled")
            href = r.get("href", "")
            body = r.get("body", "").replace("\n", " ")[:300]
            parts.append(f"- **[{title}]({href})**  \n  {body}")
        parts.append("")

    if any(not isinstance(c, Exception) and c for c in url_contents):
        parts.append("## Full Article Content")
        for url, content in zip(urls_to_fetch, url_contents):
            if isinstance(content, Exception) or not content:
                continue
            parts.append(f"### Source: {url}")
            parts.append(content[:3500])
            parts.append("")

    return "\n".join(parts)

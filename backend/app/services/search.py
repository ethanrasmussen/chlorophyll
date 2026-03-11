from typing import List
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.db import Node, Conversation
from app.schemas.schemas import SearchResult


async def search_nodes(db: AsyncSession, query: str, limit: int = 30) -> List[SearchResult]:
    if not query or not query.strip():
        return []

    # Use pg_trgm similarity search with ILIKE fallback for short queries
    stmt = (
        select(
            Node.id,
            Node.conversation_id,
            Node.role,
            Node.content,
            Node.created_at,
            Conversation.title.label("conversation_title"),
        )
        .join(Conversation, Conversation.id == Node.conversation_id)
        .where(Node.content.ilike(f"%{query}%"))
        .order_by(Node.created_at.desc())
        .limit(limit)
    )

    result = await db.execute(stmt)
    rows = result.all()

    results = []
    for row in rows:
        excerpt = _extract_excerpt(row.content, query)
        results.append(
            SearchResult(
                node_id=row.id,
                conversation_id=row.conversation_id,
                conversation_title=row.conversation_title,
                role=row.role,
                excerpt=excerpt,
                created_at=row.created_at,
            )
        )
    return results


def _extract_excerpt(content: str, query: str, context_chars: int = 150) -> str:
    lower = content.lower()
    idx = lower.find(query.lower())
    if idx == -1:
        return content[:context_chars] + ("…" if len(content) > context_chars else "")

    start = max(0, idx - context_chars // 2)
    end = min(len(content), idx + len(query) + context_chars // 2)
    excerpt = content[start:end]
    if start > 0:
        excerpt = "…" + excerpt
    if end < len(content):
        excerpt += "…"
    return excerpt

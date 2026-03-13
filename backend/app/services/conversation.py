import uuid
from datetime import datetime, timezone
from typing import List, Optional, Tuple
from sqlalchemy import select, update, func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.db import Conversation, Node, MessageRole, Setting
from app.schemas.schemas import (
    ConversationCreate, ConversationUpdate, NodeCreate, NodeUpdate,
    SettingsUpdate,
)
from app.config import settings as app_settings


# ── Conversations ──────────────────────────────────────────────────────────────

async def list_conversations(db: AsyncSession) -> List[Conversation]:
    result = await db.execute(
        select(Conversation).order_by(Conversation.updated_at.desc())
    )
    return list(result.scalars().all())


async def get_conversation(db: AsyncSession, conv_id: uuid.UUID) -> Optional[Conversation]:
    result = await db.execute(
        select(Conversation).where(Conversation.id == conv_id)
    )
    return result.scalar_one_or_none()


async def create_conversation(
    db: AsyncSession, data: ConversationCreate
) -> Conversation:
    now = datetime.now(timezone.utc)
    conv = Conversation(
        title=data.title or "New conversation",
        system_prompt=data.system_prompt,
        created_at=now,
        updated_at=now,
    )
    db.add(conv)
    await db.flush()
    await db.refresh(conv)
    return conv


async def update_conversation(
    db: AsyncSession, conv_id: uuid.UUID, data: ConversationUpdate
) -> Optional[Conversation]:
    conv = await get_conversation(db, conv_id)
    if not conv:
        return None
    if data.title is not None:
        conv.title = data.title
    if data.system_prompt is not None:
        conv.system_prompt = data.system_prompt
    if data.last_opened_node_id is not None:
        conv.last_opened_node_id = data.last_opened_node_id
    conv.updated_at = datetime.now(timezone.utc)
    await db.flush()
    await db.refresh(conv)
    return conv


async def delete_conversation(db: AsyncSession, conv_id: uuid.UUID) -> bool:
    conv = await get_conversation(db, conv_id)
    if not conv:
        return False
    # Null out the FK reference first so cascade-deleting nodes doesn't
    # violate the fk_conv_last_node constraint.
    conv.last_opened_node_id = None
    await db.flush()
    await db.delete(conv)
    await db.flush()
    return True


# ── Nodes ──────────────────────────────────────────────────────────────────────

async def get_node(db: AsyncSession, node_id: uuid.UUID) -> Optional[Node]:
    result = await db.execute(select(Node).where(Node.id == node_id))
    return result.scalar_one_or_none()


async def get_conversation_nodes(
    db: AsyncSession, conv_id: uuid.UUID
) -> List[Node]:
    result = await db.execute(
        select(Node)
        .where(Node.conversation_id == conv_id)
        .order_by(Node.depth, Node.created_at)
    )
    return list(result.scalars().all())


async def get_node_path(
    db: AsyncSession, node_id: uuid.UUID
) -> List[Node]:
    """Walk from root to node_id, returning the ordered ancestor chain."""
    path = []
    current_id = node_id
    while current_id is not None:
        result = await db.execute(select(Node).where(Node.id == current_id))
        node = result.scalar_one_or_none()
        if not node:
            break
        path.append(node)
        current_id = node.parent_id
    path.reverse()
    return path


async def get_node_children(db: AsyncSession, node_id: uuid.UUID) -> List[Node]:
    result = await db.execute(
        select(Node).where(Node.parent_id == node_id).order_by(Node.created_at)
    )
    return list(result.scalars().all())


async def count_conversation_nodes(
    db: AsyncSession, conv_id: uuid.UUID
) -> int:
    result = await db.execute(
        select(func.count()).where(Node.conversation_id == conv_id)
    )
    return result.scalar_one()


async def create_node(
    db: AsyncSession, conv_id: uuid.UUID, data: NodeCreate
) -> Node:
    parent_depth = 0
    if data.parent_id:
        parent = await get_node(db, data.parent_id)
        if parent:
            parent_depth = parent.depth

    node = Node(
        conversation_id=conv_id,
        parent_id=data.parent_id,
        role=MessageRole(data.role),
        content=data.content,
        model_id=data.model_id,
        created_at=datetime.now(timezone.utc),
        depth=parent_depth + 1 if data.parent_id else 0,
    )
    db.add(node)
    await db.flush()
    await db.refresh(node)

    # Bump conversation updated_at
    await db.execute(
        update(Conversation)
        .where(Conversation.id == conv_id)
        .values(updated_at=datetime.now(timezone.utc))
    )

    return node


async def create_assistant_node(
    db: AsyncSession, conv_id: uuid.UUID, parent_id: uuid.UUID, model_id: str
) -> Node:
    parent = await get_node(db, parent_id)
    depth = (parent.depth + 1) if parent else 0
    node = Node(
        conversation_id=conv_id,
        parent_id=parent_id,
        role=MessageRole.assistant,
        content="",
        model_id=model_id,
        created_at=datetime.now(timezone.utc),
        depth=depth,
        is_incomplete=True,
    )
    db.add(node)
    await db.flush()
    await db.refresh(node)
    return node


async def update_node_content(
    db: AsyncSession,
    node_id: uuid.UUID,
    content: str,
    is_incomplete: bool = False,
) -> Optional[Node]:
    node = await get_node(db, node_id)
    if not node:
        return None
    node.content = content
    node.is_incomplete = is_incomplete

    # Bump conversation updated_at
    await db.execute(
        update(Conversation)
        .where(Conversation.id == node.conversation_id)
        .values(updated_at=datetime.now(timezone.utc))
    )
    await db.flush()
    await db.refresh(node)
    return node


async def edit_node(
    db: AsyncSession, node_id: uuid.UUID, data: NodeUpdate
) -> Optional[Node]:
    node = await get_node(db, node_id)
    if not node:
        return None
    # Verify leaf: node must have no children
    children = await get_node_children(db, node_id)
    if children:
        raise ValueError("Cannot edit a node that has children")
    node.content = data.content
    await db.flush()
    await db.refresh(node)
    return node


async def delete_node(db: AsyncSession, node_id: uuid.UUID) -> bool:
    node = await get_node(db, node_id)
    if not node:
        return False
    await db.delete(node)
    await db.flush()
    return True


async def auto_title_from_content(content: str) -> str:
    words = content.split()
    title = " ".join(words[:10])
    if len(words) > 10:
        title += "…"
    return title or "New conversation"


# ── Settings ──────────────────────────────────────────────────────────────────

async def get_settings(db: AsyncSession) -> dict:
    result = await db.execute(select(Setting))
    rows = result.scalars().all()
    return {row.key: row.value for row in rows}


async def update_settings(db: AsyncSession, data: SettingsUpdate) -> dict:
    updates = {}
    if data.global_system_prompt is not None:
        updates["global_system_prompt"] = data.global_system_prompt
    if data.default_model_id is not None:
        updates["default_model_id"] = data.default_model_id

    for key, value in updates.items():
        result = await db.execute(select(Setting).where(Setting.key == key))
        setting = result.scalar_one_or_none()
        if setting:
            setting.value = value
        else:
            db.add(Setting(key=key, value=value))

    await db.flush()
    return await get_settings(db)


async def get_effective_system_prompt(
    db: AsyncSession, conversation: Conversation
) -> Optional[str]:
    """Return per-conversation prompt if set, else global, else None."""
    if conversation.system_prompt:
        return conversation.system_prompt
    settings_map = await get_settings(db)
    global_prompt = settings_map.get("global_system_prompt", "")
    return global_prompt if global_prompt else None

import uuid
from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.schemas.schemas import NodeCreate, NodeUpdate, NodeOut, ConversationUpdate
from app.services import conversation as svc
from app.config import settings

router = APIRouter(prefix="/conversations/{conv_id}/nodes", tags=["nodes"])


@router.get("", response_model=List[NodeOut])
async def get_all_nodes(conv_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    conv = await svc.get_conversation(db, conv_id)
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return await svc.get_conversation_nodes(db, conv_id)


@router.get("/{node_id}/path", response_model=List[NodeOut])
async def get_node_path(
    conv_id: uuid.UUID, node_id: uuid.UUID, db: AsyncSession = Depends(get_db)
):
    node = await svc.get_node(db, node_id)
    if not node or node.conversation_id != conv_id:
        raise HTTPException(status_code=404, detail="Node not found")
    return await svc.get_node_path(db, node_id)


@router.post("", response_model=NodeOut, status_code=201)
async def create_node(
    conv_id: uuid.UUID, data: NodeCreate, db: AsyncSession = Depends(get_db)
):
    conv = await svc.get_conversation(db, conv_id)
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")

    # Enforce node limit
    count = await svc.count_conversation_nodes(db, conv_id)
    if count >= settings.MAX_NODES_PER_CONVERSATION:
        raise HTTPException(
            status_code=422,
            detail=f"Node limit of {settings.MAX_NODES_PER_CONVERSATION} reached for this conversation.",
        )

    if data.parent_id:
        parent = await svc.get_node(db, data.parent_id)
        if not parent or parent.conversation_id != conv_id:
            raise HTTPException(status_code=404, detail="Parent node not found")

    # Auto-title if this is the first user message
    if data.role == "user" and not conv.last_opened_node_id:
        title = await svc.auto_title_from_content(data.content)
        await svc.update_conversation(db, conv_id, ConversationUpdate(title=title))

    node = await svc.create_node(db, conv_id, data)
    return node


@router.patch("/{node_id}", response_model=NodeOut)
async def edit_node(
    conv_id: uuid.UUID,
    node_id: uuid.UUID,
    data: NodeUpdate,
    db: AsyncSession = Depends(get_db),
):
    node = await svc.get_node(db, node_id)
    if not node or node.conversation_id != conv_id:
        raise HTTPException(status_code=404, detail="Node not found")
    if node.role != "user":
        raise HTTPException(status_code=422, detail="Only user nodes can be edited")
    try:
        updated = await svc.edit_node(db, node_id, data)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    return updated


@router.delete("/{node_id}", status_code=204)
async def delete_node(
    conv_id: uuid.UUID, node_id: uuid.UUID, db: AsyncSession = Depends(get_db)
):
    node = await svc.get_node(db, node_id)
    if not node or node.conversation_id != conv_id:
        raise HTTPException(status_code=404, detail="Node not found")
    await svc.delete_node(db, node_id)

import uuid
from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.schemas.schemas import ConversationCreate, ConversationUpdate, ConversationOut, ConversationListItem
from app.services import conversation as svc

router = APIRouter(prefix="/conversations", tags=["conversations"])


@router.get("", response_model=List[ConversationListItem])
async def list_conversations(db: AsyncSession = Depends(get_db)):
    return await svc.list_conversations(db)


@router.post("", response_model=ConversationOut, status_code=201)
async def create_conversation(
    data: ConversationCreate, db: AsyncSession = Depends(get_db)
):
    return await svc.create_conversation(db, data)


@router.get("/{conv_id}", response_model=ConversationOut)
async def get_conversation(conv_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    conv = await svc.get_conversation(db, conv_id)
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return conv


@router.patch("/{conv_id}", response_model=ConversationOut)
async def update_conversation(
    conv_id: uuid.UUID,
    data: ConversationUpdate,
    db: AsyncSession = Depends(get_db),
):
    conv = await svc.update_conversation(db, conv_id, data)
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return conv


@router.delete("/{conv_id}", status_code=204)
async def delete_conversation(conv_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    deleted = await svc.delete_conversation(db, conv_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Conversation not found")

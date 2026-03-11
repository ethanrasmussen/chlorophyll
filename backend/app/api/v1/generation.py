import uuid
import json
import asyncio
import logging
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.schemas.schemas import GenerateRequest
from app.services import conversation as conv_svc
from app.services import llm as llm_svc
from app.config import settings

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/conversations/{conv_id}/nodes/{node_id}",
    tags=["generation"],
)

# Track active generation node IDs globally (one at a time)
_active_generation: dict = {"node_id": None}


@router.post("/generate")
async def generate_response(
    conv_id: uuid.UUID,
    node_id: uuid.UUID,
    data: GenerateRequest,
    db: AsyncSession = Depends(get_db),
):
    # Validate conversation and node
    conv = await conv_svc.get_conversation(db, conv_id)
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")

    user_node = await conv_svc.get_node(db, node_id)
    if not user_node or user_node.conversation_id != conv_id:
        raise HTTPException(status_code=404, detail="Node not found")
    if user_node.role != "user":
        raise HTTPException(status_code=422, detail="Can only generate responses for user nodes")

    # Enforce single active generation
    if _active_generation["node_id"] is not None:
        raise HTTPException(
            status_code=409,
            detail="Another generation is already in progress. Cancel it first.",
        )

    # Validate model
    provider = settings.get_provider_for_model(data.model_id)
    if not provider:
        raise HTTPException(
            status_code=422,
            detail=f"No provider configured for model '{data.model_id}'",
        )

    # Get message history up to and including the user node
    path = await conv_svc.get_node_path(db, node_id)
    messages = [{"role": n.role.value, "content": n.content} for n in path]

    # Resolve system prompt
    system_prompt = data.system_prompt_override
    if system_prompt is None:
        system_prompt = await conv_svc.get_effective_system_prompt(db, conv)

    # Create assistant node placeholder
    assistant_node = await conv_svc.create_assistant_node(
        db, conv_id, node_id, data.model_id
    )
    await db.commit()

    _active_generation["node_id"] = str(assistant_node.id)

    async def event_stream():
        full_content = ""
        failed = False
        try:
            async for token in llm_svc.stream_response(
                data.model_id, messages, system_prompt, str(assistant_node.id)
            ):
                full_content += token
                yield f"event: token\ndata: {json.dumps({'token': token, 'node_id': str(assistant_node.id)})}\n\n"

            # Save completed content
            async with db.begin_nested():
                await conv_svc.update_node_content(
                    db, assistant_node.id, full_content, is_incomplete=False
                )
                # Update last_opened_node_id
                from app.schemas.schemas import ConversationUpdate
                await conv_svc.update_conversation(
                    db, conv_id,
                    ConversationUpdate(last_opened_node_id=assistant_node.id)
                )
            await db.commit()

            yield f"event: done\ndata: {json.dumps({'node_id': str(assistant_node.id), 'content': full_content})}\n\n"

        except asyncio.CancelledError:
            failed = True
            raise
        except Exception as exc:
            failed = True
            logger.error("Generation error for node %s: %s", assistant_node.id, exc)
            # Save partial content as incomplete
            try:
                async with db.begin_nested():
                    await conv_svc.update_node_content(
                        db, assistant_node.id, full_content, is_incomplete=True
                    )
                await db.commit()
            except Exception:
                pass
            yield f"event: error\ndata: {json.dumps({'error': str(exc), 'node_id': str(assistant_node.id)})}\n\n"
        finally:
            _active_generation["node_id"] = None
            if failed and not full_content:
                # Delete empty incomplete node
                try:
                    await conv_svc.delete_node(db, assistant_node.id)
                    await db.commit()
                except Exception:
                    pass

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@router.delete("/generate", status_code=204)
async def cancel_generation(
    conv_id: uuid.UUID,
    node_id: uuid.UUID,
):
    """Cancel an in-progress generation for a node."""
    llm_svc.cancel_stream(str(node_id))
    _active_generation["node_id"] = None


@router.get("/generation/status")
async def get_generation_status():
    return {"active_node_id": _active_generation.get("node_id")}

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


@router.post("/generate")
async def generate_response(
    conv_id: uuid.UUID,
    node_id: uuid.UUID,
    data: GenerateRequest,
    db: AsyncSession = Depends(get_db),
):
    conv = await conv_svc.get_conversation(db, conv_id)
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")

    user_node = await conv_svc.get_node(db, node_id)
    if not user_node or user_node.conversation_id != conv_id:
        raise HTTPException(status_code=404, detail="Node not found")
    if user_node.role != "user":
        raise HTTPException(status_code=422, detail="Can only generate responses for user nodes")

    provider = settings.get_provider_for_model(data.model_id)
    if not provider:
        raise HTTPException(
            status_code=422,
            detail=f"No provider configured for model '{data.model_id}'",
        )

    path = await conv_svc.get_node_path(db, node_id)
    messages = [{"role": n.role.value, "content": n.content} for n in path]

    system_prompt = data.system_prompt_override
    if system_prompt is None:
        system_prompt = await conv_svc.get_effective_system_prompt(db, conv)

    assistant_node = await conv_svc.create_assistant_node(
        db, conv_id, node_id, data.model_id
    )
    await db.commit()

    async def event_stream():
        full_content = ""
        failed = False
        nid = str(assistant_node.id)

        # ── Deck generation mode ─────────────────────────────────────────────
        if data.deck_mode:
            try:
                from app.services import deck as deck_svc
                from app.services.research import deep_research

                deck_topic = data.deck_topic or (messages[-1]["content"] if messages else "")
                research_context = None

                if data.research_mode:
                    yield f"event: tool_call\ndata: {json.dumps({'tool': 'deep_research', 'label': f'Researching: \"{deck_topic[:60]}\"', 'id': 'research', 'node_id': nid})}\n\n"
                    research_context = await deep_research(deck_topic)
                    yield f"event: tool_result\ndata: {json.dumps({'tool': 'deep_research', 'id': 'research', 'summary': f'Research complete ({len(research_context.split())} words)', 'node_id': nid})}\n\n"

                yield f"event: tool_call\ndata: {json.dumps({'tool': 'generate_deck', 'label': f'Generating slide deck: \"{deck_topic[:50]}\"', 'id': 'deck', 'node_id': nid})}\n\n"

                deck_result = await deck_svc.generate_deck(deck_topic, data.model_id, research_context)

                full_content = "__deck__" + json.dumps({
                    "title": deck_result["title"],
                    "slides": deck_result["slides"],
                    "file_id": deck_result["file_id"],
                    "pdf_file_id": deck_result.get("pdf_file_id", ""),
                    "slide_image_ids": deck_result.get("slide_image_ids", []),
                })

                n_slides = len(deck_result['slides'])
                deck_summary = f"{n_slides} slides generated"
                yield f"event: tool_result\ndata: {json.dumps({'tool': 'generate_deck', 'id': 'deck', 'summary': deck_summary, 'node_id': nid})}\n\n"
                yield f"event: deck\ndata: {json.dumps({**deck_result, 'node_id': nid})}\n\n"

                async with db.begin_nested():
                    await conv_svc.update_node_content(
                        db, assistant_node.id, full_content, is_incomplete=False
                    )
                    from app.schemas.schemas import ConversationUpdate
                    await conv_svc.update_conversation(
                        db, conv_id,
                        ConversationUpdate(last_opened_node_id=assistant_node.id),
                    )
                await db.commit()

                yield f"event: done\ndata: {json.dumps({'node_id': nid, 'content': full_content})}\n\n"

            except asyncio.CancelledError:
                failed = True
                raise
            except Exception as exc:
                failed = True
                logger.error("Deck generation error for node %s: %s", assistant_node.id, exc)
                yield f"event: error\ndata: {json.dumps({'error': str(exc), 'node_id': nid})}\n\n"
            finally:
                if failed and not full_content:
                    try:
                        await conv_svc.delete_node(db, assistant_node.id)
                        await db.commit()
                    except Exception:
                        pass
            return

        # ── Edit design mode ─────────────────────────────────────────────────
        if data.edit_design_mode:
            try:
                from app.services import design as design_svc

                design_description = data.design_description or (
                    messages[-1]["content"] if messages else ""
                )

                yield f"event: tool_call\ndata: {json.dumps({'tool': 'edit_design', 'label': f'Editing interactive widget: \"{design_description[:60]}\"', 'id': 'design', 'node_id': nid})}\n\n"

                design_result = await design_svc.edit_design(data.existing_file_id or "", design_description, data.model_id)

                full_content = "__design__" + json.dumps({
                    "file_id": design_result["file_id"],
                    "title": design_result["title"],
                })

                yield f"event: tool_result\ndata: {json.dumps({'tool': 'edit_design', 'id': 'design', 'summary': 'Widget updated', 'node_id': nid})}\n\n"
                yield f"event: design\ndata: {json.dumps({**design_result, 'node_id': nid})}\n\n"

                async with db.begin_nested():
                    await conv_svc.update_node_content(
                        db, assistant_node.id, full_content, is_incomplete=False
                    )
                    from app.schemas.schemas import ConversationUpdate
                    await conv_svc.update_conversation(
                        db, conv_id,
                        ConversationUpdate(last_opened_node_id=assistant_node.id),
                    )
                await db.commit()

                yield f"event: done\ndata: {json.dumps({'node_id': nid, 'content': full_content})}\n\n"

            except asyncio.CancelledError:
                failed = True
                raise
            except Exception as exc:
                failed = True
                logger.error("Edit design error for node %s: %s", assistant_node.id, exc)
                yield f"event: error\ndata: {json.dumps({'error': str(exc), 'node_id': nid})}\n\n"
            finally:
                if failed and not full_content:
                    try:
                        await conv_svc.delete_node(db, assistant_node.id)
                        await db.commit()
                    except Exception:
                        pass
            return

        # ── Design generation mode ───────────────────────────────────────────
        if data.design_mode:
            try:
                from app.services import design as design_svc

                design_description = data.design_description or (
                    messages[-1]["content"] if messages else ""
                )

                yield f"event: tool_call\ndata: {json.dumps({'tool': 'generate_design', 'label': f'Generating interactive widget: \"{design_description[:60]}\"', 'id': 'design', 'node_id': nid})}\n\n"

                design_result = await design_svc.generate_design(design_description, data.model_id)

                full_content = "__design__" + json.dumps({
                    "file_id": design_result["file_id"],
                    "title": design_result["title"],
                })

                yield f"event: tool_result\ndata: {json.dumps({'tool': 'generate_design', 'id': 'design', 'summary': 'Widget generated', 'node_id': nid})}\n\n"
                yield f"event: design\ndata: {json.dumps({**design_result, 'node_id': nid})}\n\n"

                async with db.begin_nested():
                    await conv_svc.update_node_content(
                        db, assistant_node.id, full_content, is_incomplete=False
                    )
                    from app.schemas.schemas import ConversationUpdate
                    await conv_svc.update_conversation(
                        db, conv_id,
                        ConversationUpdate(last_opened_node_id=assistant_node.id),
                    )
                await db.commit()

                yield f"event: done\ndata: {json.dumps({'node_id': nid, 'content': full_content})}\n\n"

            except asyncio.CancelledError:
                failed = True
                raise
            except Exception as exc:
                failed = True
                logger.error("Design generation error for node %s: %s", assistant_node.id, exc)
                yield f"event: error\ndata: {json.dumps({'error': str(exc), 'node_id': nid})}\n\n"
            finally:
                if failed and not full_content:
                    try:
                        await conv_svc.delete_node(db, assistant_node.id)
                        await db.commit()
                    except Exception:
                        pass
            return

        # ── Normal LLM streaming ─────────────────────────────────────────────
        try:
            async for event_type, event_data in llm_svc.stream_response(
                data.model_id,
                messages,
                system_prompt,
                str(assistant_node.id),
                research_mode=data.research_mode,
            ):
                if event_type == "token":
                    token = event_data.get("token", "")
                    full_content += token
                    yield f"event: token\ndata: {json.dumps({'token': token, 'node_id': nid})}\n\n"

                elif event_type == "tool_call":
                    yield f"event: tool_call\ndata: {json.dumps({**event_data, 'node_id': nid})}\n\n"

                elif event_type == "tool_result":
                    yield f"event: tool_result\ndata: {json.dumps({**event_data, 'node_id': nid})}\n\n"

                elif event_type == "error":
                    raise Exception(event_data.get("error", "Unknown error"))

            # Persist completed content
            async with db.begin_nested():
                await conv_svc.update_node_content(
                    db, assistant_node.id, full_content, is_incomplete=False
                )
                from app.schemas.schemas import ConversationUpdate
                await conv_svc.update_conversation(
                    db, conv_id,
                    ConversationUpdate(last_opened_node_id=assistant_node.id),
                )
            await db.commit()

            yield f"event: done\ndata: {json.dumps({'node_id': nid, 'content': full_content})}\n\n"

        except asyncio.CancelledError:
            failed = True
            raise
        except Exception as exc:
            failed = True
            logger.error("Generation error for node %s: %s", assistant_node.id, exc)
            try:
                async with db.begin_nested():
                    await conv_svc.update_node_content(
                        db, assistant_node.id, full_content, is_incomplete=True
                    )
                await db.commit()
            except Exception:
                pass
            yield f"event: error\ndata: {json.dumps({'error': str(exc), 'node_id': nid})}\n\n"
        finally:
            if failed and not full_content:
                try:
                    await conv_svc.delete_node(db, assistant_node.id)
                    await db.commit()
                except Exception:
                    pass

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.delete("/generate", status_code=204)
async def cancel_generation(conv_id: uuid.UUID, node_id: uuid.UUID):
    llm_svc.cancel_stream(str(node_id))

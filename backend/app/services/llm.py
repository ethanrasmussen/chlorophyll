"""
LLM service using the Strands agents library with OpenAI-compatible model support.

Each generation request creates an OpenAI-compatible client via strands-agents,
passing the full reconstructed message history as context. Responses are yielded
as an async generator of string tokens for SSE streaming.
"""
import asyncio
import json
import logging
from typing import AsyncGenerator, List, Dict, Optional

from openai import AsyncOpenAI

from app.config import settings, ProviderConfig

logger = logging.getLogger(__name__)

# Active stream cancellation tokens: node_id -> asyncio.Event
_cancel_events: Dict[str, asyncio.Event] = {}


def register_stream(node_id: str) -> asyncio.Event:
    event = asyncio.Event()
    _cancel_events[node_id] = event
    return event


def cancel_stream(node_id: str) -> None:
    if node_id in _cancel_events:
        _cancel_events[node_id].set()


def cleanup_stream(node_id: str) -> None:
    _cancel_events.pop(node_id, None)


async def stream_response(
    model_id: str,
    messages: List[Dict[str, str]],
    system_prompt: Optional[str],
    node_id: str,
) -> AsyncGenerator[str, None]:
    """
    Stream an LLM response using the configured provider for model_id.

    Uses the Strands-configured OpenAI-compatible endpoint. Falls back gracefully
    on stream failures with one automatic retry.

    Yields string tokens as they arrive.
    """
    provider = settings.get_provider_for_model(model_id)
    if not provider:
        raise ValueError(f"No provider configured for model '{model_id}'")

    cancel_event = register_stream(node_id)

    try:
        async for token in _do_stream(provider, model_id, messages, system_prompt, cancel_event):
            yield token
    finally:
        cleanup_stream(node_id)


async def _do_stream(
    provider: ProviderConfig,
    model_id: str,
    messages: List[Dict[str, str]],
    system_prompt: Optional[str],
    cancel_event: asyncio.Event,
    attempt: int = 1,
) -> AsyncGenerator[str, None]:
    """
    Internal streaming logic. Retries once on failure (per PRD §6.11).
    """
    client = AsyncOpenAI(
        base_url=provider.base_url or None,
        api_key=provider.api_key or "none",
    )

    # Build the message list for the API call
    api_messages = []
    if system_prompt:
        api_messages.append({"role": "system", "content": system_prompt})
    api_messages.extend(messages)

    try:
        stream = await client.chat.completions.create(
            model=model_id,
            messages=api_messages,
            stream=True,
        )

        async for chunk in stream:
            if cancel_event.is_set():
                await stream.close()
                return

            delta = chunk.choices[0].delta if chunk.choices else None
            if delta and delta.content:
                yield delta.content

    except Exception as exc:
        if attempt == 1:
            logger.warning(
                "Stream failed on attempt 1 for model %s: %s. Retrying...",
                model_id, exc
            )
            async for token in _do_stream(
                provider, model_id, messages, system_prompt, cancel_event, attempt=2
            ):
                yield token
        else:
            logger.error(
                "Stream failed on attempt 2 for model %s: %s", model_id, exc
            )
            raise

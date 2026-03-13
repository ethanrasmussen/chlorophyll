"""
LLM service supporting OpenAI-compatible and native Anthropic providers.

Provider type is controlled by LLM_PROVIDER_N_TYPE in .env:
  - "openai"    (default) — uses AsyncOpenAI client, hits /chat/completions
  - "anthropic" — uses AsyncAnthropic client, hits /messages

Custom auth headers (e.g. X-API-Key for Apigee gateways) are supported via
LLM_PROVIDER_N_API_KEY_HEADER.
"""
import asyncio
import logging
from typing import AsyncGenerator, List, Dict, Optional

from openai import AsyncOpenAI
from anthropic import AsyncAnthropic

from app.config import settings, ProviderConfig

logger = logging.getLogger(__name__)

# Per-node cancellation events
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
    try:
        if provider.provider_type == "anthropic":
            async for token in _stream_anthropic(provider, model_id, messages, system_prompt, cancel_event):
                yield token
        else:
            async for token in _stream_openai(provider, model_id, messages, system_prompt, cancel_event):
                yield token
    except Exception as exc:
        if attempt == 1:
            logger.warning("Stream attempt 1 failed for %s: %s — retrying", model_id, exc)
            async for token in _do_stream(provider, model_id, messages, system_prompt, cancel_event, attempt=2):
                yield token
        else:
            logger.error("Stream attempt 2 failed for %s: %s", model_id, exc)
            raise


async def _stream_openai(
    provider: ProviderConfig,
    model_id: str,
    messages: List[Dict[str, str]],
    system_prompt: Optional[str],
    cancel_event: asyncio.Event,
) -> AsyncGenerator[str, None]:
    if provider.api_key_header and provider.api_key_header.lower() != "authorization":
        client = AsyncOpenAI(
            base_url=provider.base_url or None,
            api_key="none",
            default_headers={provider.api_key_header: provider.api_key or ""},
        )
    else:
        client = AsyncOpenAI(
            base_url=provider.base_url or None,
            api_key=provider.api_key or "none",
        )

    api_messages = []
    if system_prompt:
        api_messages.append({"role": "system", "content": system_prompt})
    api_messages.extend(messages)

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


async def _stream_anthropic(
    provider: ProviderConfig,
    model_id: str,
    messages: List[Dict[str, str]],
    system_prompt: Optional[str],
    cancel_event: asyncio.Event,
) -> AsyncGenerator[str, None]:
    # Build extra headers — Anthropic SDK sends x-api-key by default,
    # but enterprise gateways may need a different header name.
    extra_headers: Dict[str, str] = {}
    if provider.api_key_header and provider.api_key_header.lower() not in ("x-api-key", "authorization"):
        extra_headers[provider.api_key_header] = provider.api_key or ""

    client = AsyncAnthropic(
        base_url=provider.base_url or None,
        api_key=provider.api_key or "none",
        default_headers=extra_headers if extra_headers else None,
    )

    # Anthropic separates system prompt from the messages array
    anthropic_messages = [
        {"role": m["role"], "content": m["content"]}
        for m in messages
        if m["role"] in ("user", "assistant")
    ]

    kwargs: Dict = dict(
        model=model_id,
        max_tokens=8096,
        messages=anthropic_messages,
    )
    if system_prompt:
        kwargs["system"] = system_prompt

    async with client.messages.stream(**kwargs) as stream:
        async for text in stream.text_stream:
            if cancel_event.is_set():
                break
            yield text

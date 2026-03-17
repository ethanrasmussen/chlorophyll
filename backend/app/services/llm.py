"""
LLM service with tool calling, URL pre-fetching, and research mode.

stream_response() yields (event_type, data_dict) tuples:
  ('token',       {'token': '...', 'node_id': '...'})
  ('tool_call',   {'tool': '...', 'label': '...', 'id': '...'})
  ('tool_result', {'tool': '...', 'id': '...', 'summary': '...'})
  ('error',       {'error': '...'})
"""
import asyncio
import json
import logging
from datetime import date
from typing import Any, AsyncGenerator, Dict, List, Optional, Tuple

from openai import AsyncOpenAI
from anthropic import AsyncAnthropic

from app.config import settings, ProviderConfig
from app.services import tools as tool_svc
from app.services.research import deep_research, RESEARCH_SYSTEM_PROMPT

logger = logging.getLogger(__name__)

# Per-node cancel events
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


StreamEvent = Tuple[str, Dict[str, Any]]


async def stream_response(
    model_id: str,
    messages: List[Dict[str, str]],
    system_prompt: Optional[str],
    node_id: str,
    research_mode: bool = False,
) -> AsyncGenerator[StreamEvent, None]:
    provider = settings.get_provider_for_model(model_id)
    if not provider:
        yield ("error", {"error": f"No provider configured for model '{model_id}'"})
        return

    cancel_event = register_stream(node_id)
    try:
        async for event in _stream_with_tools(
            provider, model_id, messages, system_prompt, cancel_event, research_mode
        ):
            yield event
    finally:
        cleanup_stream(node_id)


async def _stream_with_tools(
    provider: ProviderConfig,
    model_id: str,
    messages: List[Dict],
    system_prompt: Optional[str],
    cancel_event: asyncio.Event,
    research_mode: bool,
    attempt: int = 1,
) -> AsyncGenerator[StreamEvent, None]:
    try:
        date_prefix = f"Today's date is {date.today().strftime('%A, %B %d, %Y')}.\n\n"
        effective_system = date_prefix + (system_prompt or "")

        # ── Research mode: gather deep context before calling LLM ──────────
        if research_mode:
            topic = next(
                (m["content"] for m in reversed(messages) if m.get("role") == "user"), ""
            )
            yield (
                "tool_call",
                {"tool": "deep_research", "label": f'Researching: "{topic[:60]}"', "id": "research"},
            )
            ctx = await deep_research(topic)
            yield (
                "tool_result",
                {"tool": "deep_research", "id": "research",
                 "summary": f"Research complete ({len(ctx.split())} words)"},
            )
            addition = f"\n\n{RESEARCH_SYSTEM_PROMPT}\n\nResearch context:\n{ctx}"
            effective_system = (effective_system + addition).strip()

        else:
            # ── Auto-fetch URLs found in the latest user message ────────────
            last_user = next(
                (m["content"] for m in reversed(messages) if m.get("role") == "user"), ""
            )
            urls = tool_svc.extract_urls(last_user)
            fetched_context = ""
            for i, url in enumerate(urls[:2]):
                uid = f"autofetch_{i}"
                yield ("tool_call", {"tool": "fetch_url",
                                     "label": f"Reading: {url[:70]}", "id": uid})
                content = await tool_svc.fetch_url(url)
                yield ("tool_result", {"tool": "fetch_url", "id": uid,
                                       "summary": f"Read {len(content.split())} words"})
                fetched_context += f"\n\nContent from {url}:\n{content[:4000]}"
            if fetched_context:
                effective_system = (effective_system + fetched_context).strip()

        # ── Agentic tool loop then stream final response ────────────────────
        image_config = settings.get_image_config()
        include_image = image_config is not None
        tools_enabled = settings.TOOLS_ENABLED

        # In research mode the context is already gathered; disable tool calls
        # so the LLM doesn't immediately exhaust DDG's rate limit again.
        effective_tools = False if research_mode else tools_enabled

        if provider.provider_type == "anthropic":
            async for event in _anthropic_loop_and_stream(
                provider, model_id, messages, effective_system,
                cancel_event, image_config, include_image, effective_tools,
            ):
                yield event
        else:
            async for event in _openai_loop_and_stream(
                provider, model_id, messages, effective_system,
                cancel_event, image_config, include_image, effective_tools,
            ):
                yield event

    except Exception as exc:
        if attempt == 1:
            logger.warning("LLM stream attempt 1 failed: %s — retrying", exc)
            async for event in _stream_with_tools(
                provider, model_id, messages, system_prompt,
                cancel_event, research_mode, attempt=2,
            ):
                yield event
        else:
            logger.error("LLM stream attempt 2 failed: %s", exc)
            raise


# ── OpenAI provider ─────────────────────────────────────────────────────────────

def _openai_client(provider: ProviderConfig) -> AsyncOpenAI:
    if provider.api_key_header and provider.api_key_header.lower() != "authorization":
        return AsyncOpenAI(
            base_url=provider.base_url or None,
            api_key="none",
            default_headers={provider.api_key_header: provider.api_key or ""},
        )
    return AsyncOpenAI(
        base_url=provider.base_url or None,
        api_key=provider.api_key or "none",
    )


async def _openai_loop_and_stream(
    provider, model_id, messages, system_prompt,
    cancel_event, image_config, include_image, tools_enabled,
):
    client = _openai_client(provider)
    api_messages: List[Dict] = []
    if system_prompt:
        api_messages.append({"role": "system", "content": system_prompt})
    api_messages.extend(messages)

    if not tools_enabled:
        async for event in _openai_stream_plain(client, model_id, api_messages, cancel_event):
            yield event
        return

    tools = tool_svc.get_openai_tools(include_image=include_image)

    for _ in range(5):
        if cancel_event.is_set():
            return
        try:
            response = await client.chat.completions.create(
                model=model_id,
                messages=api_messages,
                tools=tools,
                tool_choice="auto",
            )
        except Exception:
            # Gateway may not support tools — fall back to plain streaming
            async for event in _openai_stream_plain(client, model_id, api_messages, cancel_event):
                yield event
            return

        choice = response.choices[0]
        if choice.finish_reason != "tool_calls" or not choice.message.tool_calls:
            break

        api_messages.append(choice.message.model_dump(exclude_unset=True))

        for tc in choice.message.tool_calls:
            inp = json.loads(tc.function.arguments)
            cid = f"tc_{tc.id[-6:]}"
            yield ("tool_call", {
                "tool": tc.function.name,
                "label": tool_svc.tool_label(tc.function.name, inp),
                "id": cid,
            })
            if cancel_event.is_set():
                return
            result = await tool_svc.execute_tool(tc.function.name, inp, image_config)
            yield ("tool_result", {
                "tool": tc.function.name,
                "id": cid,
                "summary": tool_svc.tool_summary(tc.function.name, result),
            })
            api_messages.append({"role": "tool", "tool_call_id": tc.id, "content": result})

    async for event in _openai_stream_plain(client, model_id, api_messages, cancel_event):
        yield event


async def _openai_stream_plain(client, model_id, messages, cancel_event):
    stream = await client.chat.completions.create(
        model=model_id, messages=messages, stream=True,
    )
    async for chunk in stream:
        if cancel_event.is_set():
            await stream.close()
            return
        delta = chunk.choices[0].delta if chunk.choices else None
        if delta and delta.content:
            yield ("token", {"token": delta.content})


# ── Anthropic provider ──────────────────────────────────────────────────────────

def _anthropic_client(provider: ProviderConfig) -> AsyncAnthropic:
    extra: Dict = {}
    if provider.api_key_header and provider.api_key_header.lower() not in (
        "x-api-key", "authorization"
    ):
        extra[provider.api_key_header] = provider.api_key or ""
    return AsyncAnthropic(
        base_url=provider.base_url or None,
        api_key=provider.api_key or "none",
        default_headers=extra if extra else None,
    )


def _serialize_anthropic_blocks(content) -> List[Dict]:
    """Convert Anthropic SDK content block objects to plain dicts for message history reuse."""
    out = []
    for block in content:
        t = getattr(block, "type", None)
        if t == "text":
            out.append({"type": "text", "text": block.text})
        elif t == "tool_use":
            out.append({
                "type": "tool_use",
                "id": block.id,
                "name": block.name,
                "input": block.input,
            })
        else:
            # Fallback: try model_dump, then repr
            try:
                out.append(block.model_dump())
            except Exception:
                out.append({"type": "text", "text": str(block)})
    return out


async def _anthropic_loop_and_stream(
    provider, model_id, messages, system_prompt,
    cancel_event, image_config, include_image, tools_enabled,
):
    client = _anthropic_client(provider)
    anthropic_msgs = [
        {"role": m["role"], "content": m["content"]}
        for m in messages
        if m.get("role") in ("user", "assistant")
    ]

    if not tools_enabled:
        async for event in _anthropic_stream_plain(
            client, model_id, anthropic_msgs, system_prompt, cancel_event
        ):
            yield event
        return

    tools = tool_svc.get_anthropic_tools(include_image=include_image)
    kwargs: Dict = {
        "model": model_id,
        "max_tokens": 8096,
        "messages": anthropic_msgs,
        "tools": tools,
    }
    if system_prompt:
        kwargs["system"] = system_prompt

    for _ in range(5):
        if cancel_event.is_set():
            return
        try:
            response = await client.messages.create(**kwargs)
        except Exception:
            async for event in _anthropic_stream_plain(
                client, model_id, anthropic_msgs, system_prompt, cancel_event
            ):
                yield event
            return

        if response.stop_reason != "tool_use":
            # Yield the text the model already produced — no second API call needed.
            for block in response.content:
                if getattr(block, "type", None) == "text" and block.text:
                    if cancel_event.is_set():
                        return
                    yield ("token", {"token": block.text})
            return

        # Serialize SDK objects → plain dicts so Pydantic v2 doesn't choke on
        # NoneType → PyBool coercion when re-passing to the next API call.
        kwargs["messages"].append({
            "role": "assistant",
            "content": _serialize_anthropic_blocks(response.content),
        })

        tool_results = []
        for block in response.content:
            if block.type != "tool_use":
                continue
            cid = f"tc_{block.id[-6:]}"
            yield ("tool_call", {
                "tool": block.name,
                "label": tool_svc.tool_label(block.name, block.input),
                "id": cid,
            })
            if cancel_event.is_set():
                return
            result = await tool_svc.execute_tool(block.name, block.input, image_config)
            yield ("tool_result", {
                "tool": block.name,
                "id": cid,
                "summary": tool_svc.tool_summary(block.name, result),
            })
            tool_results.append({
                "type": "tool_result",
                "tool_use_id": block.id,
                "content": result,
            })
        kwargs["messages"].append({"role": "user", "content": tool_results})

    # Loop exhausted (5 tool rounds) — stream a final response without tools.
    final_kwargs = {k: v for k, v in kwargs.items() if k != "tools"}
    async for event in _anthropic_stream_plain(
        client, model_id, final_kwargs.get("messages", anthropic_msgs),
        system_prompt, cancel_event, kwargs_override=final_kwargs,
    ):
        yield event


async def _anthropic_stream_plain(
    client, model_id, messages, system_prompt, cancel_event,
    kwargs_override: Optional[Dict] = None,
):
    kwargs = kwargs_override or {
        "model": model_id,
        "max_tokens": 8096,
        "messages": messages,
    }
    if system_prompt and "system" not in kwargs:
        kwargs["system"] = system_prompt

    async with client.messages.stream(**kwargs) as stream:
        async for text in stream.text_stream:
            if cancel_event.is_set():
                break
            yield ("token", {"token": text})

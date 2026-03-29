from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime
from uuid import UUID
from enum import Enum


class MessageRole(str, Enum):
    user = "user"
    assistant = "assistant"


# ── Conversations ──────────────────────────────────────────────────────────────

class ConversationCreate(BaseModel):
    title: Optional[str] = None
    system_prompt: Optional[str] = None


class ConversationUpdate(BaseModel):
    title: Optional[str] = None
    system_prompt: Optional[str] = None
    last_opened_node_id: Optional[UUID] = None


class ConversationOut(BaseModel):
    id: UUID
    title: str
    system_prompt: Optional[str]
    created_at: datetime
    updated_at: datetime
    last_opened_node_id: Optional[UUID]

    model_config = {"from_attributes": True}


class ConversationListItem(BaseModel):
    id: UUID
    title: str
    created_at: datetime
    updated_at: datetime
    last_opened_node_id: Optional[UUID]

    model_config = {"from_attributes": True}


# ── Nodes ──────────────────────────────────────────────────────────────────────

class NodeCreate(BaseModel):
    parent_id: Optional[UUID] = None
    role: MessageRole
    content: str
    model_id: Optional[str] = None


class NodeUpdate(BaseModel):
    content: str


class NodeOut(BaseModel):
    id: UUID
    conversation_id: UUID
    parent_id: Optional[UUID]
    role: MessageRole
    content: str
    model_id: Optional[str]
    created_at: datetime
    depth: int
    is_incomplete: bool

    model_config = {"from_attributes": True}


# ── Generation ────────────────────────────────────────────────────────────────

class GenerateRequest(BaseModel):
    model_id: str
    system_prompt_override: Optional[str] = None
    research_mode: bool = False
    deck_mode: bool = False
    deck_topic: Optional[str] = None
    design_mode: bool = False
    design_description: Optional[str] = None
    edit_design_mode: bool = False
    existing_file_id: Optional[str] = None


# ── Settings ──────────────────────────────────────────────────────────────────

class SettingOut(BaseModel):
    key: str
    value: str

    model_config = {"from_attributes": True}


class SettingsUpdate(BaseModel):
    global_system_prompt: Optional[str] = None
    default_model_id: Optional[str] = None


class SettingsAll(BaseModel):
    global_system_prompt: str
    default_model_id: str


# ── Models ────────────────────────────────────────────────────────────────────

class ProviderModels(BaseModel):
    provider: str
    models: List[str]


class ModelsResponse(BaseModel):
    providers: List[ProviderModels]
    default_model: str


# ── Search ────────────────────────────────────────────────────────────────────

class SearchResult(BaseModel):
    node_id: UUID
    conversation_id: UUID
    conversation_title: str
    role: MessageRole
    excerpt: str
    created_at: datetime

    model_config = {"from_attributes": True}


class SearchResponse(BaseModel):
    results: List[SearchResult]
    query: str


# ── Export ────────────────────────────────────────────────────────────────────

class ExportRequest(BaseModel):
    format: str = "markdown"  # "markdown" | "json"
    scope: str = "branch"     # "branch" | "full"
    node_id: Optional[UUID] = None

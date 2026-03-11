# Product Requirements Document: Branching LLM Chat Application

**Working Title:** Branching
**Document Version:** 1.1
**Date:** 2026-03-11
**Status:** Draft — All requirements confirmed

---

## Table of Contents

1. [Overview](#1-overview)
2. [Goals & Success Criteria](#2-goals--success-criteria)
3. [User Personas](#3-user-personas)
4. [System Architecture](#4-system-architecture)
5. [Data Model](#5-data-model)
6. [Feature Specifications](#6-feature-specifications)
   - 6.1 [Conversation Management](#61-conversation-management)
   - 6.2 [Chat View](#62-chat-view)
   - 6.3 [Tree View](#63-tree-view)
   - 6.4 [Branching](#64-branching)
   - 6.5 [Regenerate](#65-regenerate)
   - 6.6 [Message Editing](#66-message-editing)
   - 6.7 [LLM & Model Configuration](#67-llm--model-configuration)
   - 6.8 [System Prompts](#68-system-prompts)
   - 6.9 [Search](#69-search)
   - 6.10 [Export](#610-export)
   - 6.11 [Streaming Responses](#611-streaming-responses)
7. [UI/UX Specification](#7-uiux-specification)
   - 7.1 [Design Language](#71-design-language)
   - 7.2 [Layout & Navigation](#72-layout--navigation)
   - 7.3 [View: Conversation History Sidebar](#73-view-conversation-history-sidebar)
   - 7.4 [View: Chat View](#74-view-chat-view)
   - 7.5 [View: Tree View](#75-view-tree-view)
   - 7.6 [Animations](#76-animations)
8. [Backend API Specification](#8-backend-api-specification)
9. [Infrastructure & Deployment](#9-infrastructure--deployment)
10. [Non-Functional Requirements](#10-non-functional-requirements)
11. [Out of Scope](#11-out-of-scope)
12. [Open Questions & Future Considerations](#12-open-questions--future-considerations)

---

## 1. Overview

**Branching** is a single-user, self-hosted LLM chat application that reimagines the conversation paradigm. Instead of linear message chains, every conversation is stored and navigated as a **tree data structure**. Users can branch off from any assistant response at any point—creating child nodes that inherit the full history up to that point—allowing them to explore multiple directions of inquiry simultaneously without losing context.

The application supports any OpenAI-compatible LLM API endpoint (Anthropic, OpenAI, Ollama, etc.) configured via environment variables, and is fully containerized for easy local deployment via Docker Compose.

### Core Value Proposition

- **Non-linear exploration:** Test multiple prompt strategies, debate different hypotheses, or explore tangential ideas without starting fresh.
- **Full context preservation:** Every branch inherits the complete message history from its ancestors.
- **Visual clarity:** A dedicated tree view gives a bird's-eye view of the entire conversation graph, making it easy to understand the full exploration space.
- **No lock-in:** Configurable to any OpenAI-compatible API endpoint.

---

## 2. Goals & Success Criteria

| Goal | Success Criteria |
|------|-----------------|
| Seamless branching UX | User can create a new branch from any assistant message in ≤2 clicks |
| Visual conversation graph | Tree view renders the full conversation tree with correct parent-child relationships |
| Multi-model support | User can configure and switch between multiple OpenAI-compatible endpoints |
| Fast response feel | Streaming responses begin rendering within 500ms of submission |
| Persistent history | All conversations and branches survive container restarts |
| Easy deployment | Full stack starts with a single `docker compose up` command |

---

## 3. User Personas

**Primary Persona: Solo Power User**

A researcher, developer, or knowledge worker running the app locally. They use LLMs intensively for complex tasks—brainstorming, code review, writing, analysis—and are frustrated by the rigidity of linear chat UIs. They want to experiment with multiple approaches in a single session without juggling multiple tabs or losing track of what they've tried. They are comfortable with Docker and environment variable configuration.

---

## 4. System Architecture

### 4.1 High-Level Architecture

```
┌─────────────────────────────────────────────────────────┐
│                     Docker Compose                        │
│                                                           │
│  ┌──────────────────┐       ┌──────────────────────────┐ │
│  │   Frontend        │       │   Backend                 │ │
│  │   Next.js / React │◄─────►│   Python / FastAPI        │ │
│  │   Port: 3000      │  HTTP │   Port: 8000              │ │
│  └──────────────────┘       └──────────┬─────────────────┘ │
│                                         │                   │
│                              ┌──────────▼──────────────┐   │
│                              │   PostgreSQL              │   │
│                              │   Port: 5432              │   │
│                              └─────────────────────────┘   │
│                                                           │
└──────────────────────────────────────────┬────────────────┘
                                            │ HTTPS
                               ┌────────────▼────────────┐
                               │  LLM Provider(s)         │
                               │  (OpenAI-compatible API) │
                               └─────────────────────────┘
```

### 4.2 Technology Stack

| Layer | Technology | Notes |
|-------|-----------|-------|
| Frontend | Next.js 14+ (App Router), React 18+, TypeScript | |
| Styling | Tailwind CSS | Custom theme tokens for vine/branch design system |
| Tree Visualization | React Flow | For the interactive tree view |
| State Management | Zustand | |
| Backend | Python 3.12+, FastAPI | Async throughout |
| LLM Integration | [Strands](https://strandsagents.com/) library | Custom base URL support via `.env` |
| Database | PostgreSQL 16 | Via SQLAlchemy ORM + Alembic migrations |
| Containerization | Docker, Docker Compose | |
| Inter-service communication | REST + Server-Sent Events (SSE) for streaming | |

---

## 5. Data Model

### 5.1 Entity Relationship Overview

```
Conversation (1) ──< (many) Node
Node (1) ──< (many) Node  [self-referential: parent → children]
```

### 5.2 `conversations` Table

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | UUID | PK | Unique conversation identifier |
| `title` | VARCHAR(255) | NOT NULL | Auto-generated from first user message; user-editable |
| `model_id` | VARCHAR(255) | NOT NULL | The model slug used (e.g. `gpt-4o`, `claude-opus-4-6`) |
| `system_prompt` | TEXT | NULLABLE | Per-conversation system prompt override. NULL = use global |
| `created_at` | TIMESTAMPTZ | NOT NULL | |
| `updated_at` | TIMESTAMPTZ | NOT NULL | Updated on any node modification |
| `last_opened_node_id` | UUID | FK → nodes.id, NULLABLE | The node the user was viewing when they last closed this conversation |

### 5.3 `nodes` Table

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | UUID | PK | |
| `conversation_id` | UUID | FK → conversations.id, NOT NULL | |
| `parent_id` | UUID | FK → nodes.id, NULLABLE | NULL for root node only |
| `role` | ENUM('user', 'assistant') | NOT NULL | Message role |
| `content` | TEXT | NOT NULL | Raw message content (Markdown) |
| `model_id` | VARCHAR(255) | NULLABLE | Model used to generate this node (assistant nodes only) |
| `created_at` | TIMESTAMPTZ | NOT NULL | |
| `depth` | INTEGER | NOT NULL | Distance from root (root = 0). Denormalized for query performance |
| `is_incomplete` | BOOLEAN | NOT NULL, DEFAULT false | True if generation was interrupted and content is partial |

**Notes:**
- The root node is always a `user` message (or a virtual root with an optional system prompt).
- Each `user` node may have exactly one `assistant` child in normal flow, but the `assistant` node may have multiple `user` children (branches).
- Branching always starts by creating a new `user` child node on an existing `assistant` node.

### 5.4 `settings` Table

A single-row key/value store for global application settings.

| Column | Type | Description |
|--------|------|-------------|
| `key` | VARCHAR(255) PK | Setting key |
| `value` | TEXT | Setting value (JSON serialized for complex values) |

**Settings keys:**

| Key | Description | Default |
|-----|-------------|---------|
| `global_system_prompt` | Default system prompt applied to all conversations | `""` |
| `default_model_id` | Model selected by default when starting a new conversation | First configured model |

### 5.5 Tree Traversal Logic

To reconstruct the message array sent to the LLM for any given node, the backend walks up the tree from the target node to the root, collecting all `(role, content)` pairs in order. This produces the correct lineage context regardless of branching depth.

---

## 6. Feature Specifications

### 6.1 Conversation Management

#### 6.1.1 Creating a Conversation

- A new conversation is created automatically when the user submits their first message in the "New Chat" input area.
- The title is auto-generated by taking the first 60 characters of the user's first message and truncating at the last word boundary, appended with `…` if truncated.
- The user may rename the conversation at any time by clicking the title in the sidebar or chat header (inline edit, confirmed with Enter / blur).
- The selected model at creation time is stored on the conversation; individual nodes also record which model generated them.

#### 6.1.2 Resuming a Conversation

- Clicking a conversation in the history sidebar opens it at `last_opened_node_id`.
- If `last_opened_node_id` is null (new/empty conversation), open at the root.
- The chat view renders the full ancestor chain from root to the resumed node.

#### 6.1.3 Deleting a Conversation

- Users can delete a conversation from the sidebar (right-click context menu or hover trash icon).
- Deletion requires confirmation via a **modal dialog** ("Are you sure? This cannot be undone.") before proceeding.
- Deleting a conversation cascades to all its nodes.

### 6.2 Chat View

The chat view is the primary interaction surface. It shows a **linear slice** of the conversation tree: the path from the root node down to the currently active (selected) node.

#### 6.2.1 Message Display

- Messages alternate between user (right-aligned, accent-colored bubble) and assistant (left-aligned, card-style).
- Assistant message content is rendered as Markdown (with syntax highlighting for code blocks).
- **Code blocks** include a copy-to-clipboard button in the top-right corner of every code block.
- Each message displays:
  - Role indicator (subtle icon/label)
  - Timestamp (relative: "2 minutes ago"; absolute on hover)
  - Model badge on assistant messages (e.g. `gpt-4o`)
  - **Branch button** (always visible — see §6.4)
  - **Edit button** (conditionally available — see §6.5)
  - **Regenerate button** on the most recent assistant message only (see §6.6)
  - **Child branch navigator** if the node has multiple children (see §6.2.2)

#### 6.2.2 Branch Navigation Within Chat View

When a node has more than one child (i.e., the user has previously branched from it), a small **branch navigator** appears below the message:

```
← Branch 2 of 3 →
```

- Left/right arrows cycle between sibling branches, updating the chat view to show the selected branch's descendant path.
- The navigator is subtle and styled to match the vine/branch theme (e.g., a small forked branch icon).
- The currently active branch index is displayed (e.g. "2 of 3").
- **To navigate to a specific branch by content, the user should switch to Tree View** — the branch navigator in Chat View is intentionally minimal. Its purpose is orientation, not deep navigation.

#### 6.2.3 Message Input

- Full-width textarea at the bottom, auto-expanding up to 6 lines.
- Keyboard shortcut: `Enter` submits, `Shift+Enter` inserts a newline.
- A model selector dropdown sits next to the submit button, showing the current model with the ability to change it before submitting.
- While the LLM is generating a response, the input is disabled and a stop button replaces the submit button. The stop button cancels the stream.
- **Only one generation may be active at a time.** If a generation is already in progress (e.g., in another part of the tree), the submit button is disabled and a subtle indicator notes that the app is busy. The user must wait for or cancel the active stream before starting a new one.

### 6.3 Tree View

The tree view provides a visual, navigable map of the entire conversation tree.

#### 6.3.1 Layout

- **Orientation:** Left-to-right. The root node is anchored to the left edge; branches extend rightward.
- **Granularity:** **Every individual message node** — both user and assistant — is represented as its own node in the tree. Nothing is collapsed, summarized, or grouped. A conversation with 20 messages and 3 branches will show all 20+ nodes individually connected.
- **Node representation:** Each node is a small card/pill containing:
  - Role icon (user = person icon, assistant = sparkle icon) — this is the **only** visual distinction between user and assistant node types. Both use the same background color and shape; role is communicated by icon alone.
  - A truncated preview of the message content (first ~40 characters)
  - Model badge (assistant nodes only, very subtle)
- **Edges:** Animated vine/branch SVG paths connecting parent to children. Edges use a natural, slightly curved organic line style (cubic bezier curves) rather than straight lines or harsh elbows.

#### 6.3.2 Interaction

- **Pan & Zoom:** The canvas is freely pannable and zoomable (mouse wheel, trackpad pinch).
- **Fit to screen:** A "fit view" button centers and scales the tree to fit the viewport.
- **Node click:** Clicking any node switches the app to Chat View, navigated to that node's branch (the view scrolls to show that node as the bottom of the active path).
- **Active path highlight:** The ancestor chain from root to the currently active node is visually distinguished (highlighted edges, slightly brighter node cards).
- **Auto-center on open:** When switching from Chat View to Tree View, the canvas automatically pans and zooms to **center on the currently active node**. The active path is highlighted immediately.
- **Mini-map:** An optional mini-map in the corner for large trees, showing a zoomed-out overview with a viewport indicator.

#### 6.3.3 View Toggle

- A toggle button (or tab) in the chat header allows seamless switching between Chat View and Tree View.
- The toggle is always visible and the transition is animated (smooth fade/slide).
- When switching from Tree View → Chat View, the currently selected node in the tree determines which branch path is displayed.

### 6.4 Branching

Branching is the central mechanic of the application.

#### 6.4.1 Triggering a Branch

- Every **assistant message** displays a **branch button** — a small icon always visible in the message's action toolbar (not just on hover).
- Clicking the branch button creates a new branch from that assistant message:
  1. The chat view **scrolls to the bottom** and the message input at the bottom is focused, clearly indicating a branch context (e.g. a subtle "Branching from [message preview]..." label appears above the input).
  2. The user types their new message and submits.
  3. A new `user` node is created as a child of the branched `assistant` node.
  4. The LLM is called with the full ancestor context + the new user message.
  5. The response becomes a new `assistant` node as a child of the new `user` node.

#### 6.4.2 Branching Rules

- Branching is possible from **any assistant node**, regardless of depth or position in the tree.
- A node may have an **unlimited number of child branches**.
- User nodes can only have a single assistant child (the direct LLM response). Only assistant nodes spawn multiple children via branching.
- When branching, the context sent to the LLM is always the **full ancestor path** from root to the node being branched from, inclusive.

#### 6.4.3 Branch Identification

- Branches are not explicitly named by the user. They are implicitly identified by the content of the first user message in that branch.
- In the branch navigator (§6.2.2) and tree view, branches are differentiated by their first-message preview text.

### 6.5 Regenerate

The **Regenerate** button appears on the **most recent assistant message only** (i.e., the deepest assistant node in the current active path).

#### 6.5.1 Behavior

- Clicking Regenerate **creates a new sibling node** — it does not overwrite the existing response. Mechanically, it is equivalent to branching from the parent user node and re-calling the LLM with the same context.
- The new response streams in and becomes the active branch.
- The original response remains accessible via the branch navigator (`← Branch 1 of 2 →`).
- Regeneration uses the currently selected model in the input dropdown (which may differ from the model that generated the original response).

#### 6.5.2 Placement

- The regenerate button (circular arrows icon) is visible only on the last assistant message.
- It is hidden on any assistant message that is not the deepest in the current path.

### 6.6 Message Editing

#### 6.5.1 Rules

- **User messages only:** Only user-authored messages can be edited. Assistant messages cannot be edited (they can be regenerated via branching).
- **Leaf nodes only:** A user message can only be edited if **it has no children** (i.e., no LLM response has been generated yet, or it is at the current tip of the conversation).
- **Disabled with tooltip on non-leaf nodes:** If a user message has children, the edit button is visible but greyed out/disabled. Hovering it shows a tooltip:
  > *"This message has replies. To explore a new direction, use the branch button on the assistant's response above."*

#### 6.5.2 Edit Flow

1. User clicks the edit (pencil) icon on an editable user message.
2. The message content becomes an inline editable textarea, pre-filled with the original content.
3. User modifies the text and clicks "Save & Resend" (or presses Enter).
4. The node's `content` is updated in-place.
5. The LLM is re-called with the updated context. The existing assistant child node's content is **replaced** (since it was a leaf, it has no further children to disrupt).
6. Clicking "Cancel" discards changes and reverts to the original content.

### 6.7 LLM & Model Configuration

#### 6.7.1 Provider Configuration via `.env`

LLM providers are configured via environment variables in the backend's `.env` file. The application uses the **Strands** library for all LLM calls, leveraging its support for custom base URLs.

Each provider is configured as a named entry. The schema supports multiple providers:

```env
# Provider 1
LLM_PROVIDER_1_NAME="OpenAI"
LLM_PROVIDER_1_BASE_URL="https://api.openai.com/v1"
LLM_PROVIDER_1_API_KEY="sk-..."
LLM_PROVIDER_1_MODELS="gpt-4o,gpt-4o-mini,gpt-4-turbo"

# Provider 2
LLM_PROVIDER_2_NAME="Local Ollama"
LLM_PROVIDER_2_BASE_URL="http://host.docker.internal:11434/v1"
LLM_PROVIDER_2_API_KEY=""
LLM_PROVIDER_2_MODELS="llama3.2,mistral,codellama"

# Provider 3
LLM_PROVIDER_3_NAME="Anthropic (via OpenAI compat)"
LLM_PROVIDER_3_BASE_URL="https://api.anthropic.com/v1"
LLM_PROVIDER_3_API_KEY="sk-ant-..."
LLM_PROVIDER_3_MODELS="claude-opus-4-6,claude-sonnet-4-6"

# Optional: default model
DEFAULT_MODEL="gpt-4o"
```

#### 6.7.2 Model Selector UI

- The model selector is a grouped dropdown in the chat input area.
- Models are grouped by provider name.
- The currently selected model is shown in a compact badge.
- The user's last-used model persists in `localStorage` / application state.
- **Model selection is per-message:** the user can freely change the model before any submission. Each assistant node records the model that generated it. Different branches in the same conversation may use different models. There is no conversation-level model lock.

#### 6.7.3 Strands Integration

- The FastAPI backend uses Strands to instantiate an LLM client for each request, configured with the appropriate `base_url` and `api_key` from the environment.
- The full message history (reconstructed from the node ancestry) is passed to Strands as the conversation context.
- Streaming is handled via Strands' streaming APIs, forwarded to the frontend via Server-Sent Events (SSE).

### 6.8 System Prompts

#### 6.8.1 Global System Prompt

- Configurable in a **Settings** panel (accessible from the sidebar footer or a settings icon).
- Applied to all new conversations unless overridden.
- If left blank, no system prompt is sent to the LLM.
- Stored in the `settings` table under key `global_system_prompt`.

#### 6.8.2 Per-Conversation System Prompt

- Configurable when creating a new conversation (via an expandable "Advanced" section in the new chat view) or by editing the conversation settings post-creation (via a settings icon in the chat header).
- If set, overrides the global system prompt for that conversation.
- If left blank/null, the global system prompt is used.
- Stored on the `conversations` table as `system_prompt`.

#### 6.8.3 Prompt Resolution Order

```
Per-conversation system prompt (if set)
  └── else: Global system prompt (if set)
        └── else: No system prompt
```

### 6.9 Search

#### 6.9.1 Scope

Full-text search across all conversation node content (both user and assistant messages).

#### 6.9.2 UI

- A search icon in the sidebar header opens a search input.
- Results appear in a list below the input, showing:
  - Conversation title
  - Matching message excerpt (with the query term highlighted)
  - Timestamp
- Clicking a result opens that conversation's chat view, navigated to the matching node.

#### 6.9.3 Implementation

- PostgreSQL full-text search (`tsvector` / `to_tsquery`) on the `nodes.content` column.
- Results ranked by relevance.
- Debounced at 300ms (no need to submit; results update as the user types).

### 6.10 Export

Users can export a conversation branch or the entire tree.

#### 6.10.1 Export Scopes

| Scope | Description |
|-------|-------------|
| **Current branch** | Export only the active linear path from root to the current node |
| **Full tree** | Export every node in the conversation tree |

#### 6.10.2 Export Formats

| Format | Description |
|--------|-------------|
| **Markdown** | Clean, human-readable `.md` file. Branches in "full tree" export are represented as nested sections. |
| **JSON** | Raw tree structure with all node metadata. Useful for reimporting or programmatic processing. |

#### 6.10.3 Access

- Export is available via a menu in the chat header (or conversation item in the sidebar).
- A format selector and scope selector appear before download begins.

### 6.11 Streaming Responses

- All LLM responses are streamed token-by-token.
- The frontend subscribes to a Server-Sent Events (SSE) endpoint for each generation request.
- The assistant message node is created in the database at stream start with empty content; content is updated in real-time as tokens arrive (either via DB updates or purely in-memory until stream completion, then persisted).
- A **typing indicator animation** (pulsing vine-leaf SVG) is shown while waiting for the first token.
- A **stop button** is visible during streaming. Clicking it:
  1. Signals the backend to cancel the Strands stream.
  2. Saves whatever content has been generated so far to the node.
  3. Returns the chat view to an idle state.
- Code blocks in streaming responses are syntax-highlighted incrementally as they are received.

#### Stream Failure Handling

If a stream fails mid-generation due to a network error or provider error:
1. The backend **automatically retries once** immediately.
2. If the retry succeeds, streaming continues from where it left off (or restarts — whichever Strands supports).
3. If the retry also fails, the partial content generated so far is **saved to the node** and the node is marked with an `incomplete` flag.
4. The frontend shows a subtle inline error indicator on the incomplete node (e.g. a warning icon with "Response incomplete — generation failed").
5. The user may branch from the incomplete node or delete it and try again.

---

## 7. UI/UX Specification

### 7.1 Design Language

#### 7.1.1 Theme: Vines & Branches

The visual identity draws from organic botanical forms — branching vines, intertwining roots, unfurling leaves. The goal is a UI that feels alive, curious, and expansive: reflecting the non-linear, exploratory nature of branching conversations.

#### 7.1.2 Color Palette

| Token | Hex | Usage |
|-------|-----|-------|
| `--color-bg-base` | `#0f1412` | Dark near-black background (main canvas) |
| `--color-bg-surface` | `#161e1b` | Cards, panels, sidebars |
| `--color-bg-elevated` | `#1e2d29` | Hover states, elevated elements |
| `--color-border` | `#2a3d38` | Subtle borders, dividers |
| `--color-accent-primary` | `#7fb5a0` | Muted sage/mint — primary interactive elements |
| `--color-accent-secondary` | `#4d8c74` | Deeper muted green — active states, highlights |
| `--color-accent-glow` | `#a8d4c2` | Light mint — text on accent, glow effects |
| `--color-text-primary` | `#dce8e3` | Main body text |
| `--color-text-secondary` | `#7fa898` | Secondary text, labels, timestamps |
| `--color-text-muted` | `#4d6b62` | Disabled states, placeholders |
| `--color-user-bubble` | `#1e3a33` | User message background |
| `--color-assistant-card` | `#182421` | Assistant message background |
| `--color-danger` | `#c97070` | Destructive actions, errors |

#### 7.1.3 Typography

| Role | Font | Size | Weight |
|------|------|------|--------|
| UI Default | `Inter` | 14px | 400 |
| Headings | `Inter` | 16–24px | 600 |
| Conversation title | `Inter` | 15px | 500 |
| Message body | `Inter` | 14px | 400 |
| Code | `JetBrains Mono` | 13px | 400 |
| Model badge | `Inter` | 11px | 500 |

#### 7.1.4 Iconography

- Use **Lucide Icons** (React) as the base icon set.
- Custom SVG icons for:
  - Branch button: a forked vine/branch icon
  - Tree view toggle: a stylized tree silhouette
  - Typing indicator: an animated unfurling leaf

### 7.2 Layout & Navigation

The app uses a two-panel layout:

```
┌────────────────────────────────────────────────────────┐
│  ┌───────────────┐  ┌──────────────────────────────────┐│
│  │   Sidebar      │  │   Main Content Area              ││
│  │               │  │                                  ││
│  │  [New Chat]   │  │  ┌──────────────────────────┐   ││
│  │               │  │  │ Chat Header               │   ││
│  │  [Search]     │  │  │ (title, model, settings,  │   ││
│  │               │  │  │  chat/tree toggle)        │   ││
│  │  Conversation │  │  └──────────────────────────┘   ││
│  │  List:        │  │                                  ││
│  │  · Conv A     │  │  Chat View  OR  Tree View        ││
│  │  · Conv B     │  │                                  ││
│  │  · Conv C     │  │                                  ││
│  │               │  │                                  ││
│  │  [Settings]   │  │                                  ││
│  └───────────────┘  └──────────────────────────────────┘│
└────────────────────────────────────────────────────────┘
```

- Sidebar is **collapsible** (toggle button or keyboard shortcut `Cmd/Ctrl + B`).
- The sidebar width is resizable (drag handle).

### 7.3 View: Conversation History Sidebar

- **Header:** App logo (stylized branching vine wordmark) + collapse button.
- **New Chat button:** Prominent at the top. Creates a new, empty chat session and focuses the input.
- **Search bar:** Below "New Chat". Typing filters/searches the conversation list (see §6.8).
- **Conversation list:** Sorted by `updated_at` descending, grouped under date headings:
  - **Today**
  - **Yesterday**
  - **Last 7 Days**
  - **Last 30 Days**
  - **Older**
  - Each item shows: conversation title (truncated to 1 line) + relative timestamp on hover
  - On hover: rename (pencil) and delete (trash) icon buttons appear
- **Settings link:** Bottom of sidebar. Opens a slide-over settings panel.

### 7.4 View: Chat View

Layout (top to bottom):

1. **Chat header bar:**
   - Left: Conversation title (editable inline on click) + **branch badge** — a subtle pill/tag always visible when the user is not on the primary (first) branch path. Example: `[ Branch 2 ]`. This gives constant spatial awareness without being intrusive.
   - Right: System prompt settings icon, Export menu, Chat/Tree view toggle button

2. **Message thread:** Scrollable message list (newest at bottom). Auto-scrolls to bottom on new messages.

3. **Message input area:**
   - Model selector dropdown
   - Auto-expanding textarea
   - Submit button (`↑` icon) / Stop button (square icon during streaming)
   - Character count (optional, shown near limit)

**Empty / Welcome state:** When no conversation is selected (or on first launch with no history), the main area shows a **branded splash screen**:
- The app's vine/branch logo prominently centered
- App name **"Branching"** in large heading typography
- A short tagline (e.g. *"Explore every direction. Lose nothing."*)
- Animated background: slowly drifting vine/tendril SVGs in `--color-border` tones
- A centered message input box below the branding to immediately start a new conversation
- Model selector and optional example prompt chips below the input
- The splash transitions out smoothly as soon as the user starts typing or submits their first message

### 7.5 View: Tree View

- Takes over the main content area (sidebar remains visible).
- Rendered using **React Flow** (preferred) or D3.js on an infinite canvas.
- **Canvas controls** (bottom-right corner):
  - Fit View button
  - Zoom In / Zoom Out
  - Mini-map toggle
- **Node cards:**
  - All nodes: same background color and rounded rectangle shape. Role is communicated **by icon only** (person icon for user, sparkle icon for assistant). This keeps the tree visually clean and avoids color noise.
  - Assistant nodes additionally show a very subtle model badge.
  - Active path nodes: glowing `--color-accent-primary` border
  - Hover state: subtle elevation + cursor pointer
- **Edges:**
  - Smooth bezier curves, color `--color-border` by default
  - Active path edges: color `--color-accent-secondary`, slightly thicker
  - Animated dashes on edges leading to nodes currently streaming
- **Node tooltips:** Hovering a node shows the full message content in a tooltip (max 300 chars, then truncated).
- **Click to navigate:** Clicking any node switches to Chat View at that node's path. This is the **primary mechanism for switching branches** — users navigate to a specific branch by clicking its node in the tree view, then return to chat view.
- **Read-only canvas:** The tree view is navigational only. Nodes cannot be dragged or rearranged.

### 7.6 Animations

All animations should feel organic and botanical, not mechanical.

| Interaction | Animation |
|-------------|-----------|
| New message appears | Fade-in + subtle upward slide |
| Branch button hover | Icon morphs/grows like an unfurling leaf (CSS transform) |
| Switching to Tree View | Canvas fades in; nodes appear with a staggered grow-from-center effect |
| New branch created in Tree View | New node "grows" out of the parent via an animated bezier path drawing itself |
| Streaming response | Typing indicator: three dots that pulse like breathing; text appears with a soft fade |
| Sidebar open/close | Smooth slide with easing |
| Conversation list hover | Subtle left-border accent color sweep |
| Tree edges (active path) | Slow animated flow along the path edges (stroke-dashoffset animation) |

---

## 8. Backend API Specification

### 8.1 Base URL

`http://localhost:8000/api/v1`

### 8.2 Conversations

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/conversations` | List all conversations (id, title, updated\_at, last\_opened\_node\_id) |
| `POST` | `/conversations` | Create a new conversation |
| `GET` | `/conversations/{id}` | Get conversation metadata |
| `PATCH` | `/conversations/{id}` | Update title or system\_prompt |
| `DELETE` | `/conversations/{id}` | Delete conversation and all nodes |

### 8.3 Nodes

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/conversations/{id}/nodes` | Get all nodes in the conversation (for tree view) |
| `GET` | `/conversations/{id}/nodes/{node_id}/path` | Get ordered ancestor path from root to node (for chat view) |
| `POST` | `/conversations/{id}/nodes` | Create a new user node (branching or continuing) |
| `PATCH` | `/conversations/{id}/nodes/{node_id}` | Edit content of a leaf user node |
| `DELETE` | `/conversations/{id}/nodes/{node_id}` | Delete a leaf node (and its assistant child if any) |

### 8.4 LLM Generation

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/conversations/{id}/nodes/{node_id}/generate` | Generate an assistant response for a user node. Returns SSE stream. |
| `DELETE` | `/conversations/{id}/nodes/{node_id}/generate` | Cancel an in-progress generation for a node |

**SSE stream format:**

```
event: token
data: {"token": "Hello", "node_id": "uuid"}

event: done
data: {"node_id": "uuid", "content": "Hello, how can I help you today?"}

event: error
data: {"error": "Model unavailable"}
```

### 8.5 Settings

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/settings` | Get all settings |
| `PATCH` | `/settings` | Update one or more settings |

### 8.6 Models

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/models` | List all configured models grouped by provider |

### 8.7 Search

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/search?q={query}` | Full-text search across all nodes. Returns matching nodes with conversation context |

### 8.8 Export

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/conversations/{id}/export?format=markdown&scope=branch&node_id={id}` | Export conversation. `scope` = `branch` or `full`. `format` = `markdown` or `json` |

---

## 9. Infrastructure & Deployment

### 9.1 Docker Compose Stack

The full application stack is defined in a single `docker-compose.yml` at the repo root.

**Services:**

| Service | Image | Port |
|---------|-------|------|
| `frontend` | Built from `./frontend/Dockerfile` | `3000:3000` |
| `backend` | Built from `./backend/Dockerfile` | `8000:8000` |
| `db` | `postgres:16-alpine` | `5432:5432` (internal only) |

**Volumes:**
- `postgres_data`: Named Docker volume for PostgreSQL data persistence.

**Networks:**
- All services on a shared `branching_network` bridge network.
- Only `frontend` and `backend` ports are exposed to host.

### 9.2 Environment Variables

**`backend/.env` (user-configured):**

```env
# Database
DATABASE_URL=postgresql+asyncpg://branching:branching@db:5432/branching

# LLM Providers (repeat block for each provider, numbered 1..N)
LLM_PROVIDER_1_NAME=OpenAI
LLM_PROVIDER_1_BASE_URL=https://api.openai.com/v1
LLM_PROVIDER_1_API_KEY=sk-...
LLM_PROVIDER_1_MODELS=gpt-4o,gpt-4o-mini

LLM_PROVIDER_2_NAME=Local Ollama
LLM_PROVIDER_2_BASE_URL=http://host.docker.internal:11434/v1
LLM_PROVIDER_2_API_KEY=
LLM_PROVIDER_2_MODELS=llama3.2,mistral

# Default model
DEFAULT_MODEL=gpt-4o

# Node limit per conversation (hard cap — creation is blocked above this number)
MAX_NODES_PER_CONVERSATION=1000
```

**`frontend/.env.local` (auto-configured by Docker Compose):**

```env
NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1
```

### 9.3 Quick Start

```bash
# Clone the repo
git clone <repo-url> branching && cd branching

# Configure your LLM providers
cp backend/.env.example backend/.env
# (edit backend/.env with your API keys and models)

# Start the full stack
docker compose up -d

# App is now live at http://localhost:3000
```

### 9.4 Database Migrations

- Alembic is used for schema migrations.
- On backend container startup, Alembic `upgrade head` is run automatically before the server starts.

### 9.5 Repository Structure

```
branching/
├── docker-compose.yml
├── frontend/
│   ├── Dockerfile
│   ├── package.json
│   ├── tailwind.config.ts
│   └── src/
│       ├── app/
│       │   ├── page.tsx          # Splash / welcome (no conversation selected)
│       │   └── chat/
│       │       └── [convId]/
│       │           └── [nodeId]/ # Deep-linked conversation+node view
│       │               └── page.tsx
│       ├── components/
│       │   ├── chat/         # Chat view components
│       │   ├── tree/         # Tree view components
│       │   ├── sidebar/      # Sidebar components
│       │   └── ui/           # Shared UI primitives
│       ├── hooks/            # Custom React hooks
│       ├── lib/              # API client, utils
│       └── store/            # Zustand state stores
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── .env.example
│   └── app/
│       ├── main.py           # FastAPI app entry
│       ├── api/
│       │   └── v1/           # Route handlers
│       ├── models/           # SQLAlchemy ORM models
│       ├── schemas/          # Pydantic request/response schemas
│       ├── services/
│       │   ├── conversation.py
│       │   ├── llm.py        # Strands integration
│       │   └── search.py
│       └── db/
│           ├── session.py
│           └── migrations/   # Alembic migrations
└── PRD.md
```

---

## 10. Non-Functional Requirements

### 10.1 Performance

| Metric | Target |
|--------|--------|
| Initial page load (frontend) | < 2s on localhost |
| API response (non-streaming) | < 200ms p95 |
| First streaming token | < 500ms after submission (network latency to LLM provider notwithstanding) |
| Tree view render (up to 500 nodes) | < 1s |
| Search query response | < 300ms |

### 10.2 Reliability

- The backend must handle SSE connection drops gracefully (client reconnect should resume streaming from last position, or re-fetch the completed response if generation finished).
- Database writes should use transactions to prevent partial/corrupt node states.

### 10.3 Accessibility

- All interactive elements must have appropriate `aria-label` attributes.
- Keyboard navigation: all core actions reachable via keyboard.
- Color contrast ratios meet WCAG 2.1 AA for primary text.

### 10.4 Browser Support

- Modern evergreen browsers: Chrome 120+, Firefox 121+, Safari 17+, Edge 120+.
- No mobile-specific layout required (desktop-first), but the layout should not be broken on tablet viewports.

---

## 11. Out of Scope

The following are explicitly excluded from v1:

- **User authentication / multi-user support:** This is a single-user, local tool. No login, no accounts.
- **Real-time collaboration:** Multiple users editing a conversation simultaneously.
- **Mobile / native apps:** Web only.
- **Voice input/output:** Text only.
- **File/image attachments:** Text-only conversations in v1. Multimodal support is a future consideration.
- **Plugin/tool use display:** While the Strands backend may support tool calling, v1 does not display tool call events or results in the chat UI.
- **Conversation import:** Export only; no import of external conversation formats.
- **Custom themes:** One theme (vine/branch dark mode). Light mode and custom themes are a future enhancement.

---

## 12. Future Considerations

### Post-v1 Ideas

- **Light mode / theme customization**
- **Multimodal support** (image attachments to user messages)
- **Tool/function call visualization** in the chat and tree views
- **Multi-user support** with authentication
- **Conversation import** from ChatGPT, Claude, etc.
- **Branch comparison view:** Side-by-side diff of two branches from a common ancestor
- **Prompt templates:** Saved prompts that can be used to quickly start a conversation or branch
- **Node annotation:** Users can add sticky notes/annotations to tree nodes
- **LLM-generated branch summaries:** Auto-summarize long branches into a single label in the tree view

---

*End of Document*

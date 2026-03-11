# Branching

> Explore every direction. Lose nothing.

A self-hosted LLM chat application where every conversation is a tree, not a line. Branch off from any response to explore multiple directions simultaneously — all branches keep their full context.

## Quick Start

```bash
# 1. Clone or download this repository
cd branching

# 2. Configure your LLM providers
cp backend/.env.example backend/.env
# Edit backend/.env — set your API keys and model list

# 3. Start the full stack
docker compose up -d

# 4. Open the app
open http://localhost:3000
```

## Features

- **Branching conversations** — Branch from any assistant message. Each branch inherits the full ancestor context.
- **Tree view** — Visualize the entire conversation as an interactive left-to-right tree (React Flow + dagre layout).
- **Multi-model support** — Any OpenAI-compatible API endpoint. Configure multiple providers via `.env`.
- **Streaming** — Responses stream token-by-token with a stop button.
- **Message editing** — Edit leaf user messages and resend.
- **Regenerate** — Get a new response from the last assistant message (creates a sibling branch).
- **Search** — Full-text search across all conversations.
- **Export** — Export any branch or full tree as Markdown or JSON.
- **System prompts** — Global default prompt + per-conversation override.
- **Persistent history** — All conversations stored in PostgreSQL, survives restarts.

## Provider Configuration

Edit `backend/.env`:

```env
LLM_PROVIDER_1_NAME=OpenAI
LLM_PROVIDER_1_BASE_URL=https://api.openai.com/v1
LLM_PROVIDER_1_API_KEY=sk-...
LLM_PROVIDER_1_MODELS=gpt-4o,gpt-4o-mini

# Add more providers as needed (increment the number)
LLM_PROVIDER_2_NAME=Local Ollama
LLM_PROVIDER_2_BASE_URL=http://host.docker.internal:11434/v1
LLM_PROVIDER_2_API_KEY=
LLM_PROVIDER_2_MODELS=llama3.2,mistral

DEFAULT_MODEL=gpt-4o
MAX_NODES_PER_CONVERSATION=1000
```

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 14, React 18, TypeScript, Tailwind CSS |
| Tree View | React Flow + dagre |
| State | Zustand |
| Backend | Python 3.12, FastAPI |
| LLM | OpenAI-compatible client (Strands-agents) |
| Database | PostgreSQL 16 + SQLAlchemy + Alembic |
| Infrastructure | Docker + Docker Compose |

## Development

```bash
# Backend only
cd backend
pip install -r requirements.txt
cp .env.example .env  # configure .env
alembic upgrade head
uvicorn app.main:app --reload

# Frontend only
cd frontend
npm install
npm run dev
```

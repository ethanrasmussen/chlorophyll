# Chlorophyll

An LLM chat application where conversations are represented with tree data structures, rather than the typical sequential conversation. This enables branching off any response to explore multiple directions simultaneously, simple backtracking, and easier context management for conversations. 

https://github.com/user-attachments/assets/f31fbfcb-32d8-49ca-9bf9-5919dafefa6a

## Quick Start
**Prerequisites:** [Git](https://git-scm.com/install/) & [Docker](https://www.docker.com/get-started/)
```bash
# 1. Clone or download this repository
git clone https://github.com/ethanrasmussen/chlorophyll.git
cd chlorophyll

# 2. Configure your LLM providers for Chlorophyll backend
cp backend/.env.example backend/.env
# Edit backend/.env - set your API keys and model list

# 3. Configure PowerPoint slide deck creation via Presenton
cp presenton.env.example presenton.env
# Edit presenton.env - set API keys & choose whether to enable image generation

# 4. Start the full stack (--build arg required initially to build Docker images)
docker compose up -d --build

# 5. Open the app
open `http://localhost:3000` in browser
```

## Features

- **Branching conversations** — Branch from any assistant message. Each branch inherits the full ancestor context.
- **Tree view** — Visualize the entire conversation as an interactive left-to-right tree (React Flow + dagre layout).
- **Multi-model support** — Any OpenAI-compatible API endpoint. Configure multiple providers via `.env`.
- **Message editing** — Edit leaf user messages and resend.
- **Regenerate** — Get a new response from the last assistant message (creates a sibling branch).
- **Search** — Full-text search across all conversations.
- **System prompts** — Global default prompt + per-conversation override.
- **Persistent history** — All conversations stored in PostgreSQL, survives container restarts.
- **Slash commands** — Slash commands (detailed below) enable deep web-based research, PPTX slide deck generation, UI widget design, and branch management tools.

## Chat Branching & Tree View

https://github.com/user-attachments/assets/359c5233-9473-4b50-b7f5-c716b6fcdd14

*Chlorophyll is built for multi-branch chat branching, with conversations represented with tree data structures rather than a sequential conversation. This enables splitting out conversations in multiple directions & easy back-tracking. Slash commands can also be compounded across branches, with `/branch` available to easily split a conversation in one message.*

## Slide Deck Generation

https://github.com/user-attachments/assets/80341e19-050c-4d24-8d90-9efdeadc7ec5

*Use the `/deck` slash command to generate PowerPoint slide decks (powered by [Presenton](https://github.com/presenton/presenton)). This can also be paired with web search & deep research capabilities for detailed decks. Image generation in slide decks can be enabled in `presenton.env`. Note that demo video is sped up for GH limitations; slide deck generation in example took ~70 seconds.*

## Deep Research Capability

https://github.com/user-attachments/assets/36842998-a6fa-41e6-b5d2-36f9b536295c

*Chlorophyll supports web search out the box, with `/research` slash command for deep research with citations. DDG used by default, with Brave support available (and recommended, see below for setup). Note that demo video is sped up for GH limitations; deep research in example took ~90 seconds.*

## UI Widget Design Tools

https://github.com/user-attachments/assets/a721d1f3-09d4-4b31-a6c3-5acd1898ff37

*Use the `/design` slash command to generate interactive UI widgets, which can be further refined via `/editdesign`. Note demo video is sped up for GH limitations; widget generation in example took ~60 seconds per generation.*

## Image Generation

https://github.com/user-attachments/assets/59609df3-f0a3-417f-9c6a-b779ddbae7a9

*Support for image generation in-chat (enable via `backend/.env`).*

## Search Across Conversations

https://github.com/user-attachments/assets/014aa3c3-787a-4a3b-98d9-93695deec3b1

*Out-of-the-box support for search across all conversation history.*

## Provider Configuration & Chlorophyll Env. Setup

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

# Adjust default chat model & max nodes settings as desired
DEFAULT_MODEL=gpt-4o
MAX_NODES_PER_CONVERSATION=1000

# Enable & adjust image generation settings
IMAGE_PROVIDER_BASE_URL=https://api.openai.com/v1
IMAGE_PROVIDER_API_KEY=sk.....
IMAGE_PROVIDER_MODEL=dall-e-3

# It's recommended to use Brave as your web search provider over default DuckDuckGo:
# Get a free Brave Search API key at: https://brave.com/search/api/
SEARCH_PROVIDER=brave
SEARCH_API_KEY=......
```


const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000/api/v1'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    ...init,
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`API ${res.status}: ${body}`)
  }
  if (res.status === 204) return undefined as T
  return res.json()
}

// ── Types ─────────────────────────────────────────────────────────────────────

export interface Conversation {
  id: string
  title: string
  system_prompt: string | null
  created_at: string
  updated_at: string
  last_opened_node_id: string | null
}

export interface Node {
  id: string
  conversation_id: string
  parent_id: string | null
  role: 'user' | 'assistant'
  content: string
  model_id: string | null
  created_at: string
  depth: number
  is_incomplete: boolean
}

export interface ProviderModels {
  provider: string
  models: string[]
}

export interface ModelsResponse {
  providers: ProviderModels[]
  default_model: string
}

export interface SettingsAll {
  global_system_prompt: string
  default_model_id: string
}

export interface SearchResult {
  node_id: string
  conversation_id: string
  conversation_title: string
  role: 'user' | 'assistant'
  excerpt: string
  created_at: string
}

// ── Conversations ─────────────────────────────────────────────────────────────

export const api = {
  conversations: {
    list: () => request<Conversation[]>('/conversations'),
    create: (data: { title?: string; system_prompt?: string }) =>
      request<Conversation>('/conversations', { method: 'POST', body: JSON.stringify(data) }),
    get: (id: string) => request<Conversation>(`/conversations/${id}`),
    update: (id: string, data: Partial<Conversation>) =>
      request<Conversation>(`/conversations/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    delete: (id: string) => request<void>(`/conversations/${id}`, { method: 'DELETE' }),
  },

  nodes: {
    list: (convId: string) => request<Node[]>(`/conversations/${convId}/nodes`),
    path: (convId: string, nodeId: string) =>
      request<Node[]>(`/conversations/${convId}/nodes/${nodeId}/path`),
    create: (convId: string, data: { parent_id?: string; role: string; content: string; model_id?: string }) =>
      request<Node>(`/conversations/${convId}/nodes`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    edit: (convId: string, nodeId: string, content: string) =>
      request<Node>(`/conversations/${convId}/nodes/${nodeId}`, {
        method: 'PATCH',
        body: JSON.stringify({ content }),
      }),
    delete: (convId: string, nodeId: string) =>
      request<void>(`/conversations/${convId}/nodes/${nodeId}`, { method: 'DELETE' }),
  },

  generation: {
    cancel: (convId: string, nodeId: string) =>
      request<void>(`/conversations/${convId}/nodes/${nodeId}/generate`, { method: 'DELETE' }),
  },

  models: {
    list: () => request<ModelsResponse>('/models'),
  },

  settings: {
    get: () => request<SettingsAll>('/settings'),
    update: (data: Partial<SettingsAll>) =>
      request<SettingsAll>('/settings', { method: 'PATCH', body: JSON.stringify(data) }),
  },

  search: {
    query: (q: string) =>
      request<{ results: SearchResult[]; query: string }>(`/search?q=${encodeURIComponent(q)}`),
  },

  export: {
    download: (convId: string, format: string, scope: string, nodeId?: string) => {
      const params = new URLSearchParams({ format, scope })
      if (nodeId) params.set('node_id', nodeId)
      return `${BASE}/conversations/${convId}/export?${params}`
    },
  },

  decks: {
    downloadUrl: (fileId: string) => `${BASE}/decks/${fileId}`,
    thumbnailUrl: (fileId: string) => `${BASE}/decks/${fileId}/thumbnail`,
  },
}

// ── SSE streaming ─────────────────────────────────────────────────────────────

export interface DeckSlide {
  title: string
  bullets: string[]
}

export interface StreamEvent {
  type: 'token' | 'done' | 'error' | 'tool_call' | 'tool_result' | 'deck' | 'design'
  // token events
  token?: string
  node_id?: string
  content?: string
  error?: string
  // tool events
  tool?: string
  label?: string
  id?: string
  summary?: string
  // deck events
  title?: string
  slides?: DeckSlide[]
  file_id?: string
  pdf_file_id?: string
  slide_image_ids?: string[]
  // design events (file_id and title shared with deck)
}

export async function* streamGenerate(
  convId: string,
  nodeId: string,
  modelId: string,
  systemPromptOverride?: string,
  signal?: AbortSignal,
  researchMode: boolean = false,
  deckMode: boolean = false,
  deckTopic?: string,
  designMode: boolean = false,
  designDescription?: string,
  editDesignMode: boolean = false,
  existingFileId?: string,
): AsyncGenerator<StreamEvent> {
  const res = await fetch(`${BASE}/conversations/${convId}/nodes/${nodeId}/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model_id: modelId,
      system_prompt_override: systemPromptOverride,
      research_mode: researchMode,
      deck_mode: deckMode,
      deck_topic: deckTopic,
      design_mode: designMode,
      design_description: designDescription,
      edit_design_mode: editDesignMode,
      existing_file_id: existingFileId,
    }),
    signal,
  })

  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`Generate API ${res.status}: ${body}`)
  }

  const reader = res.body!.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })

    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''

    let eventType = ''
    let dataLine = ''

    for (const line of lines) {
      if (line.startsWith('event: ')) {
        eventType = line.slice(7).trim()
      } else if (line.startsWith('data: ')) {
        dataLine = line.slice(6).trim()
      } else if (line === '' && eventType && dataLine) {
        try {
          const parsed = JSON.parse(dataLine)
          yield { type: eventType as StreamEvent['type'], ...parsed }
        } catch {
          // ignore malformed lines
        }
        eventType = ''
        dataLine = ''
      }
    }
  }
}

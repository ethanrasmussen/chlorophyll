import { create } from 'zustand'
import { api, Conversation, Node, ModelsResponse, streamGenerate } from '@/lib/api'
import { useUIStore } from '@/store/uiStore'

interface ConversationStore {
  // Data
  conversations: Conversation[]
  activeConversationId: string | null
  activeNodeId: string | null
  treeNodes: Node[]          // all nodes in active conversation
  currentPath: Node[]        // root → active node
  models: ModelsResponse | null
  selectedModel: string

  // Generation state
  isGenerating: boolean
  generatingNodeId: string | null  // the assistant node being streamed into
  streamingContent: string
  branchFromNodeId: string | null  // assistant node we're branching from

  // Abort
  abortController: AbortController | null

  // Actions
  loadConversations: () => Promise<void>
  loadModels: () => Promise<void>
  setActiveConversation: (id: string | null) => Promise<void>
  setActiveNode: (nodeId: string) => Promise<void>
  setSelectedModel: (model: string) => void
  setBranchFrom: (nodeId: string | null) => void

  createConversationAndSend: (content: string, systemPrompt?: string) => Promise<void>
  sendMessage: (content: string) => Promise<void>
  regenerate: (assistantNodeId: string) => Promise<void>
  stopGeneration: () => Promise<void>
  editAndResend: (userNodeId: string, newContent: string) => Promise<void>

  sendMultiBranch: (preamble: string, branches: string[]) => Promise<void>

  deleteConversation: (id: string) => Promise<void>
  renameConversation: (id: string, title: string) => Promise<void>

  refreshTreeNodes: () => Promise<void>

  // Internal — not called from UI directly
  _streamResponse: (convId: string, userNodeId: string) => Promise<void>
}

export const useConversationStore = create<ConversationStore>((set, get) => ({
  conversations: [],
  activeConversationId: null,
  activeNodeId: null,
  treeNodes: [],
  currentPath: [],
  models: null,
  selectedModel: '',
  isGenerating: false,
  generatingNodeId: null,
  streamingContent: '',
  branchFromNodeId: null,
  abortController: null,

  loadConversations: async () => {
    const conversations = await api.conversations.list()
    set({ conversations })
  },

  loadModels: async () => {
    const models = await api.models.list()
    const storedModel = typeof window !== 'undefined' ? localStorage.getItem('selectedModel') : null
    const allModels = models.providers.flatMap(p => p.models)
    const validStored = storedModel && allModels.includes(storedModel) ? storedModel : null
    set({
      models,
      selectedModel: validStored || models.default_model || allModels[0] || '',
    })
  },

  setSelectedModel: (model) => {
    if (typeof window !== 'undefined') localStorage.setItem('selectedModel', model)
    set({ selectedModel: model })
  },

  setBranchFrom: (nodeId) => set({ branchFromNodeId: nodeId }),

  setActiveConversation: async (id) => {
    if (!id) {
      set({ activeConversationId: null, activeNodeId: null, treeNodes: [], currentPath: [] })
      return
    }
    set({ activeConversationId: id })

    const [conv, nodes] = await Promise.all([
      api.conversations.get(id),
      api.nodes.list(id),
    ])

    const targetNodeId = conv.last_opened_node_id || nodes[0]?.id
    if (!targetNodeId) {
      set({ treeNodes: nodes, currentPath: [] })
      return
    }

    const path = await api.nodes.path(id, targetNodeId)
    set({ treeNodes: nodes, currentPath: path, activeNodeId: targetNodeId })
  },

  setActiveNode: async (nodeId) => {
    const { activeConversationId } = get()
    if (!activeConversationId) return
    const path = await api.nodes.path(activeConversationId, nodeId)
    set({ activeNodeId: nodeId, currentPath: path, branchFromNodeId: null })

    // Update last_opened_node_id
    await api.conversations.update(activeConversationId, { last_opened_node_id: nodeId } as any)
  },

  refreshTreeNodes: async () => {
    const { activeConversationId } = get()
    if (!activeConversationId) return
    const nodes = await api.nodes.list(activeConversationId)
    set({ treeNodes: nodes })
  },

  createConversationAndSend: async (content, systemPrompt) => {
    const conv = await api.conversations.create({ system_prompt: systemPrompt })
    set(s => ({ conversations: [conv, ...s.conversations] }))
    set({ activeConversationId: conv.id, treeNodes: [], currentPath: [] })

    // Create user node (root — no parent)
    const userNode = await api.nodes.create(conv.id, {
      role: 'user',
      content,
    })

    // Reload conversation (title auto-updated)
    const updated = await api.conversations.get(conv.id)
    set(s => ({
      conversations: s.conversations.map(c => c.id === conv.id ? updated : c),
      treeNodes: [userNode],
      currentPath: [userNode],
      activeNodeId: userNode.id,
    }))

    await get()._streamResponse(conv.id, userNode.id)
  },

  sendMessage: async (content) => {
    const { activeConversationId, currentPath, branchFromNodeId } = get()
    if (!activeConversationId) return

    // Determine parent: branchFromNodeId overrides currentPath tip
    const parentId = branchFromNodeId || currentPath[currentPath.length - 1]?.id || null

    const userNode = await api.nodes.create(activeConversationId, {
      parent_id: parentId ?? undefined,
      role: 'user',
      content,
    })

    const newPath = branchFromNodeId
      ? [...currentPath.slice(0, currentPath.findIndex(n => n.id === branchFromNodeId) + 1), userNode]
      : [...currentPath, userNode]

    set(s => ({
      treeNodes: [...s.treeNodes, userNode],
      currentPath: newPath,
      activeNodeId: userNode.id,
      branchFromNodeId: null,
    }))

    await get()._streamResponse(activeConversationId, userNode.id)
  },

  regenerate: async (assistantNodeId) => {
    const { activeConversationId, currentPath, treeNodes } = get()
    if (!activeConversationId) return

    // Find the parent user node of the assistant we're regenerating from
    const assistantNode = treeNodes.find(n => n.id === assistantNodeId)
    if (!assistantNode?.parent_id) return

    set({ branchFromNodeId: null })
    await get()._streamResponse(activeConversationId, assistantNode.parent_id)
  },

  stopGeneration: async () => {
    const { abortController, activeConversationId, generatingNodeId } = get()
    if (abortController) abortController.abort()
    if (activeConversationId && generatingNodeId) {
      await api.generation.cancel(activeConversationId, generatingNodeId).catch(() => {})
    }
    set({ isGenerating: false, abortController: null })
  },

  editAndResend: async (userNodeId, newContent) => {
    const { activeConversationId, currentPath, treeNodes } = get()
    if (!activeConversationId) return

    // Edit the user node content
    const updated = await api.nodes.edit(activeConversationId, userNodeId, newContent)

    // Delete the existing assistant child (leaf)
    const assistantChild = treeNodes.find(n => n.parent_id === userNodeId && n.role === 'assistant')
    if (assistantChild) {
      await api.nodes.delete(activeConversationId, assistantChild.id)
    }

    // Update store
    const newPath = currentPath.map(n => n.id === userNodeId ? updated : n).filter(n => n.id !== assistantChild?.id)
    const newTreeNodes = treeNodes
      .map(n => n.id === userNodeId ? updated : n)
      .filter(n => n.id !== assistantChild?.id)

    set({ currentPath: newPath, treeNodes: newTreeNodes, activeNodeId: updated.id })

    // Re-stream
    await get()._streamResponse(activeConversationId, userNodeId)
  },

  deleteConversation: async (id) => {
    await api.conversations.delete(id)
    set(s => ({
      conversations: s.conversations.filter(c => c.id !== id),
      ...(s.activeConversationId === id
        ? { activeConversationId: null, activeNodeId: null, treeNodes: [], currentPath: [] }
        : {}),
    }))
  },

  renameConversation: async (id, title) => {
    const updated = await api.conversations.update(id, { title } as any)
    set(s => ({
      conversations: s.conversations.map(c => c.id === id ? updated : c),
    }))
  },

  sendMultiBranch: async (preamble, branches) => {
    const { activeConversationId, currentPath, branchFromNodeId, selectedModel } = get()
    if (!activeConversationId || branches.length === 0) return

    const parentId = branchFromNodeId || currentPath[currentPath.length - 1]?.id || null

    // Switch to tree view immediately so user can watch branches stream in
    useUIStore.getState().setActiveView('tree')
    set({ branchFromNodeId: null })

    // Create all user nodes first, in parallel
    const userNodes = await Promise.all(
      branches.map(branchContent => {
        const message = preamble ? `${preamble}\n${branchContent}` : branchContent
        return api.nodes.create(activeConversationId, {
          parent_id: parentId ?? undefined,
          role: 'user',
          content: message,
        })
      })
    )

    // Add user nodes + streaming placeholders to treeNodes
    const placeholders: Node[] = userNodes.map((un, idx) => ({
      id: `__mb_${idx}_${un.id}__`,
      conversation_id: activeConversationId,
      parent_id: un.id,
      role: 'assistant' as const,
      content: '',
      model_id: selectedModel,
      created_at: new Date().toISOString(),
      depth: un.depth + 1,
      is_incomplete: true,
    }))

    set(s => ({
      treeNodes: [...s.treeNodes, ...userNodes, ...placeholders],
    }))

    // Stream all branches in parallel
    await Promise.all(
      userNodes.map(async (userNode, idx) => {
        const placeholderId = placeholders[idx].id
        try {
          for await (const event of streamGenerate(
            activeConversationId, userNode.id, selectedModel
          )) {
            if (event.type === 'token' && event.token) {
              set(s => ({
                treeNodes: s.treeNodes.map(n =>
                  n.id === placeholderId
                    ? { ...n, content: n.content + event.token! }
                    : n
                ),
              }))
            } else if (event.type === 'done' && event.node_id) {
              const finalNode: Node = {
                id: event.node_id,
                conversation_id: activeConversationId,
                parent_id: userNode.id,
                role: 'assistant',
                content: event.content ?? '',
                model_id: selectedModel,
                created_at: new Date().toISOString(),
                depth: userNode.depth + 1,
                is_incomplete: false,
              }
              set(s => ({
                treeNodes: s.treeNodes.map(n =>
                  n.id === placeholderId ? finalNode : n
                ),
              }))
            }
          }
        } catch {
          // Mark placeholder as failed but keep partial content
          set(s => ({
            treeNodes: s.treeNodes.map(n =>
              n.id === placeholderId ? { ...n, is_incomplete: true } : n
            ),
          }))
        }
      })
    )

    // Final sync with server
    await get().refreshTreeNodes()
    const updatedConv = await api.conversations.get(activeConversationId)
    set(s => ({
      conversations: s.conversations.map(c => c.id === activeConversationId ? updatedConv : c),
    }))
  },

  // Internal: stream a response for a user node
  _streamResponse: async (convId: string, userNodeId: string) => {
    const { selectedModel } = get()
    const controller = new AbortController()

    // Placeholder assistant node in the path for immediate UI feedback
    const placeholder: Node = {
      id: '__streaming__',
      conversation_id: convId,
      parent_id: userNodeId,
      role: 'assistant',
      content: '',
      model_id: selectedModel,
      created_at: new Date().toISOString(),
      depth: 0,
      is_incomplete: true,
    }

    set(s => ({
      isGenerating: true,
      generatingNodeId: null,
      streamingContent: '',
      abortController: controller,
      currentPath: [...s.currentPath, placeholder],
      treeNodes: [...s.treeNodes, placeholder],
    }))

    let accumulated = ''
    let realNodeId: string | null = null

    try {
      for await (const event of streamGenerate(
        convId, userNodeId, selectedModel, undefined, controller.signal
      )) {
        if (event.type === 'token' && event.token) {
          accumulated += event.token
          realNodeId = event.node_id ?? realNodeId
          set(s => ({
            generatingNodeId: event.node_id ?? s.generatingNodeId,
            streamingContent: accumulated,
            currentPath: s.currentPath.map(n =>
              n.id === '__streaming__' ? { ...n, content: accumulated, id: event.node_id ?? n.id } : n
            ),
            treeNodes: s.treeNodes.map(n =>
              n.id === '__streaming__' ? { ...n, content: accumulated, id: event.node_id ?? n.id } : n
            ),
          }))
        } else if (event.type === 'done') {
          const finalId = event.node_id!
          const finalNode: Node = {
            id: finalId,
            conversation_id: convId,
            parent_id: userNodeId,
            role: 'assistant',
            content: event.content ?? accumulated,
            model_id: selectedModel,
            created_at: new Date().toISOString(),
            depth: 0,
            is_incomplete: false,
          }
          set(s => ({
            isGenerating: false,
            generatingNodeId: null,
            streamingContent: '',
            activeNodeId: finalId,
            currentPath: s.currentPath.map(n =>
              (n.id === '__streaming__' || n.id === finalId) ? finalNode : n
            ),
            treeNodes: s.treeNodes.map(n =>
              (n.id === '__streaming__' || n.id === finalId) ? finalNode : n
            ),
          }))

          // Reload tree nodes and update conversation list
          await get().refreshTreeNodes()
          const updatedConv = await api.conversations.get(convId)
          set(s => ({
            conversations: s.conversations.map(c => c.id === convId ? updatedConv : c),
          }))
          return
        } else if (event.type === 'error') {
          throw new Error(event.error ?? 'Generation failed')
        }
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        // User cancelled — keep partial content
        if (realNodeId && accumulated) {
          const confirmedNodeId: string = realNodeId
          set(s => ({
            isGenerating: false,
            currentPath: s.currentPath.map(n =>
              n.id === '__streaming__' || n.id === confirmedNodeId
                ? { ...n, id: confirmedNodeId, content: accumulated, is_incomplete: true }
                : n
            ),
            treeNodes: s.treeNodes.map(n =>
              n.id === '__streaming__' || n.id === confirmedNodeId
                ? { ...n, id: confirmedNodeId, content: accumulated, is_incomplete: true }
                : n
            ),
          }))
        } else {
          // Remove placeholder
          set(s => ({
            isGenerating: false,
            currentPath: s.currentPath.filter(n => n.id !== '__streaming__'),
            treeNodes: s.treeNodes.filter(n => n.id !== '__streaming__'),
          }))
        }
      } else {
        // Error — keep partial if any
        set(s => ({
          isGenerating: false,
          currentPath: s.currentPath.map(n =>
            n.id === '__streaming__'
              ? { ...n, content: accumulated || 'Generation failed.', is_incomplete: true }
              : n
          ),
          treeNodes: s.treeNodes.map(n =>
            n.id === '__streaming__'
              ? { ...n, content: accumulated || 'Generation failed.', is_incomplete: true }
              : n
          ),
        }))
      }
    } finally {
      set({ isGenerating: false, abortController: null, generatingNodeId: null })
    }
  },
}))

'use client'
import { useCallback, useEffect, useMemo } from 'react'
import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  useReactFlow,
  BackgroundVariant,
  ReactFlowProvider,
  Node as RFNode,
  Edge as RFEdge,
} from 'reactflow'
import dagre from '@dagrejs/dagre'
import 'reactflow/dist/style.css'
import { ConversationNode, ConversationNodeData } from './ConversationNode'
import { ConversationEdge, ConversationEdgeData } from './ConversationEdge'
import { useConversationStore } from '@/store/conversationStore'
import { useUIStore } from '@/store/uiStore'
import { ChatHeader } from '@/components/chat/ChatHeader'
import type { Node as ApiNode } from '@/lib/api'

const nodeTypes = { conversationNode: ConversationNode }
const edgeTypes = { conversationEdge: ConversationEdge }

const NODE_WIDTH = 200
const NODE_HEIGHT = 72

function layoutNodes(
  apiNodes: ApiNode[],
  activePathIds: Set<string>,
  activeNodeId: string | null,
): { rfNodes: RFNode[]; rfEdges: RFEdge[] } {
  if (apiNodes.length === 0) return { rfNodes: [], rfEdges: [] }

  const g = new dagre.graphlib.Graph()
  g.setDefaultEdgeLabel(() => ({}))
  g.setGraph({ rankdir: 'LR', nodesep: 60, ranksep: 100, marginx: 40, marginy: 40 })

  apiNodes.forEach(n => g.setNode(n.id, { width: NODE_WIDTH, height: NODE_HEIGHT }))
  apiNodes.forEach(n => {
    if (n.parent_id) g.setEdge(n.parent_id, n.id)
  })

  dagre.layout(g)

  const rfNodes: RFNode<ConversationNodeData>[] = apiNodes.map(n => {
    const pos = g.node(n.id)
    return {
      id: n.id,
      type: 'conversationNode',
      position: { x: pos.x - NODE_WIDTH / 2, y: pos.y - NODE_HEIGHT / 2 },
      data: {
        role: n.role,
        content: n.content,
        model_id: n.model_id,
        is_incomplete: n.is_incomplete,
        isInActivePath: activePathIds.has(n.id),
        isActive: n.id === activeNodeId,
      },
    }
  })

  const rfEdges: RFEdge<ConversationEdgeData>[] = apiNodes
    .filter(n => n.parent_id)
    .map(n => ({
      id: `e-${n.parent_id}-${n.id}`,
      source: n.parent_id!,
      target: n.id,
      type: 'conversationEdge',
      data: {
        isInActivePath: activePathIds.has(n.parent_id!) && activePathIds.has(n.id),
      },
    }))

  return { rfNodes, rfEdges }
}

function TreeViewInner() {
  const { treeNodes, currentPath, activeNodeId, setActiveNode } = useConversationStore()
  const { setActiveView } = useUIStore()
  const { fitView, setCenter } = useReactFlow()

  const activePathIds = useMemo(
    () => new Set(currentPath.map(n => n.id)),
    [currentPath]
  )

  const { rfNodes: initialNodes, rfEdges: initialEdges } = useMemo(
    () => layoutNodes(treeNodes, activePathIds, activeNodeId),
    [treeNodes, activePathIds, activeNodeId]
  )

  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges)

  // Re-layout when tree data changes
  useEffect(() => {
    const { rfNodes, rfEdges } = layoutNodes(treeNodes, activePathIds, activeNodeId)
    setNodes(rfNodes)
    setEdges(rfEdges)
  }, [treeNodes, activePathIds, activeNodeId])

  // Auto-center on active node when tree view opens
  useEffect(() => {
    if (!activeNodeId || nodes.length === 0) return
    const activeNode = nodes.find(n => n.id === activeNodeId)
    if (activeNode) {
      const cx = activeNode.position.x + NODE_WIDTH / 2
      const cy = activeNode.position.y + NODE_HEIGHT / 2
      setTimeout(() => setCenter(cx, cy, { zoom: 1, duration: 600 }), 100)
    } else {
      setTimeout(() => fitView({ duration: 500, padding: 0.2 }), 100)
    }
  }, [activeNodeId])

  const handleNodeClick = useCallback(
    (_: React.MouseEvent, node: RFNode) => {
      setActiveNode(node.id)
      setActiveView('chat')
    },
    [setActiveNode, setActiveView]
  )

  return (
    <div className="w-full h-full">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={handleNodeClick}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        panOnScroll
        zoomOnScroll
        minZoom={0.1}
        maxZoom={2}
        proOptions={{ hideAttribution: true }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={20}
          size={1}
          color="#1e2d29"
        />
        <Controls
          showInteractive={false}
          position="bottom-right"
        />
        <MiniMap
          nodeColor={(n) => {
            const d = n.data as ConversationNodeData
            if (d.isActive) return '#7fb5a0'
            if (d.isInActivePath) return '#4d8c74'
            return '#2a3d38'
          }}
          maskColor="rgba(15, 20, 18, 0.7)"
          position="bottom-left"
        />
      </ReactFlow>
    </div>
  )
}

export function TreeView() {
  return (
    <div className="flex flex-col h-full">
      <ChatHeader />
      <div className="flex-1 relative">
        <ReactFlowProvider>
          <TreeViewInner />
        </ReactFlowProvider>
      </div>
    </div>
  )
}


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
import { PairNode, PairNodeData } from './ConversationNode'
import { ConversationEdge, ConversationEdgeData } from './ConversationEdge'
import { useConversationStore } from '@/store/conversationStore'
import { useUIStore } from '@/store/uiStore'
import { ChatHeader } from '@/components/chat/ChatHeader'
import type { Node as ApiNode } from '@/lib/api'

const nodeTypes = { pairNode: PairNode }
const edgeTypes = { conversationEdge: ConversationEdge }

const NODE_WIDTH = 220
const NODE_HEIGHT_DEFAULT = 100
const NODE_HEIGHT_DESIGN = 148  // taller to accommodate the thumbnail

function nodeHeight(assistantContent: string | null): number {
  if (assistantContent?.startsWith('__design__')) return NODE_HEIGHT_DESIGN
  return NODE_HEIGHT_DEFAULT
}

interface NodePair {
  userNode: ApiNode
  assistantNode: ApiNode | null
}

function buildPairs(apiNodes: ApiNode[]): NodePair[] {
  return apiNodes
    .filter(n => n.role === 'user')
    .map(userNode => {
      const assistantNode =
        apiNodes.find(n => n.parent_id === userNode.id && n.role === 'assistant') ?? null
      return { userNode, assistantNode }
    })
}

function layoutPairs(
  pairs: NodePair[],
  activePathIds: Set<string>,
  activeNodeId: string | null,
): { rfNodes: RFNode[]; rfEdges: RFEdge[] } {
  if (pairs.length === 0) return { rfNodes: [], rfEdges: [] }

  // Map assistant node id → pair (for building edges)
  const asstToPair = new Map<string, NodePair>()
  pairs.forEach(p => {
    if (p.assistantNode) asstToPair.set(p.assistantNode.id, p)
  })

  const g = new dagre.graphlib.Graph()
  g.setDefaultEdgeLabel(() => ({}))
  g.setGraph({ rankdir: 'LR', nodesep: 70, ranksep: 110, marginx: 40, marginy: 40 })

  pairs.forEach(p => g.setNode(p.userNode.id, { width: NODE_WIDTH, height: nodeHeight(p.assistantNode?.content ?? null) }))

  // Edge from pair A → pair B when B's userNode.parent_id === A's assistantNode.id
  pairs.forEach(p => {
    if (!p.userNode.parent_id) return
    const parentPair = asstToPair.get(p.userNode.parent_id)
    if (parentPair) g.setEdge(parentPair.userNode.id, p.userNode.id)
  })

  dagre.layout(g)

  const isPairActive = (p: NodePair) =>
    activePathIds.has(p.userNode.id) ||
    (p.assistantNode != null && activePathIds.has(p.assistantNode.id))

  const isPairCurrent = (p: NodePair) =>
    p.userNode.id === activeNodeId ||
    (p.assistantNode != null && p.assistantNode.id === activeNodeId)

  const rfNodes: RFNode<PairNodeData>[] = pairs.map(p => {
    const pos = g.node(p.userNode.id)
    return {
      id: p.userNode.id,
      type: 'pairNode',
      position: { x: pos.x - NODE_WIDTH / 2, y: pos.y - nodeHeight(p.assistantNode?.content ?? null) / 2 },
      data: {
        userContent: p.userNode.content,
        assistantContent: p.assistantNode?.content ?? null,
        assistantModel: p.assistantNode?.model_id ?? null,
        assistantIncomplete: p.assistantNode?.is_incomplete ?? false,
        isInActivePath: isPairActive(p),
        isActive: isPairCurrent(p),
      },
    }
  })

  const rfEdges: RFEdge<ConversationEdgeData>[] = pairs
    .filter(p => p.userNode.parent_id && asstToPair.has(p.userNode.parent_id))
    .map(p => {
      const parentPair = asstToPair.get(p.userNode.parent_id!)!
      const edgeActive = isPairActive(parentPair) && isPairActive(p)
      return {
        id: `e-${parentPair.userNode.id}-${p.userNode.id}`,
        source: parentPair.userNode.id,
        target: p.userNode.id,
        type: 'conversationEdge',
        data: { isInActivePath: edgeActive },
      }
    })

  return { rfNodes, rfEdges }
}

function TreeViewInner() {
  const { treeNodes, currentPath, activeNodeId, setActiveNode, navigateToStreamingBranch } = useConversationStore()
  const { setActiveView } = useUIStore()
  const { fitView, setCenter } = useReactFlow()

  const activePathIds = useMemo(
    () => new Set(currentPath.map(n => n.id)),
    [currentPath]
  )

  const pairs = useMemo(() => buildPairs(treeNodes), [treeNodes])

  const { rfNodes: initialNodes, rfEdges: initialEdges } = useMemo(
    () => layoutPairs(pairs, activePathIds, activeNodeId),
    [pairs, activePathIds, activeNodeId]
  )

  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges)

  useEffect(() => {
    const { rfNodes, rfEdges } = layoutPairs(pairs, activePathIds, activeNodeId)
    setNodes(rfNodes)
    setEdges(rfEdges)
  }, [pairs, activePathIds, activeNodeId])

  // Auto-center on active pair when tree view opens
  useEffect(() => {
    if (!activeNodeId || nodes.length === 0) return

    // Find the RF node (pair) that contains the active node
    const activePair = pairs.find(
      p => p.userNode.id === activeNodeId || p.assistantNode?.id === activeNodeId
    )
    const rfNodeId = activePair?.userNode.id
    const rfNode = rfNodeId ? nodes.find(n => n.id === rfNodeId) : null

    if (rfNode) {
      const nh = nodeHeight(activePair?.assistantNode?.content ?? null)
      const cx = rfNode.position.x + NODE_WIDTH / 2
      const cy = rfNode.position.y + nh / 2
      setTimeout(() => setCenter(cx, cy, { zoom: 1, duration: 600 }), 100)
    } else {
      setTimeout(() => fitView({ duration: 500, padding: 0.2 }), 100)
    }
  }, [activeNodeId])

  const handleNodeClick = useCallback(
    (_: React.MouseEvent, node: RFNode) => {
      const pair = pairs.find(p => p.userNode.id === node.id)
      if (!pair) return
      const assistantId = pair.assistantNode?.id
      setActiveView('chat')
      if (assistantId && assistantId.startsWith('__')) {
        // Streaming placeholder — show live stream in chat view
        navigateToStreamingBranch(pair.userNode.id, assistantId)
      } else if (assistantId) {
        setActiveNode(assistantId)
      } else {
        setActiveNode(pair.userNode.id)
      }
    },
    [pairs, setActiveNode, setActiveView, navigateToStreamingBranch]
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
        <Controls showInteractive={false} position="bottom-right" />
        <MiniMap
          nodeColor={(n) => {
            const d = n.data as PairNodeData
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

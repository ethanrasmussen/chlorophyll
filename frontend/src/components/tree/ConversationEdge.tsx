'use client'
import { memo } from 'react'
import { EdgeProps, getBezierPath, BaseEdge } from 'reactflow'

export interface ConversationEdgeData {
  isInActivePath: boolean
}

export const ConversationEdge = memo(function ConversationEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
}: EdgeProps<ConversationEdgeData>) {
  const [edgePath] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    curvature: 0.35,
  })

  const isActive = data?.isInActivePath

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          stroke: isActive ? '#4d8c74' : '#2a3d38',
          strokeWidth: isActive ? 2 : 1.5,
          opacity: isActive ? 1 : 0.6,
        }}
      />
      {/* Active path animated flow */}
      {isActive && (
        <path
          d={edgePath}
          fill="none"
          stroke="#7fb5a0"
          strokeWidth={2}
          strokeDasharray="6 10"
          strokeLinecap="round"
          style={{
            strokeDashoffset: 0,
            animation: 'dashFlow 2s linear infinite',
            opacity: 0.5,
          }}
        />
      )}
      <style>{`
        @keyframes dashFlow {
          to { stroke-dashoffset: -32; }
        }
      `}</style>
    </>
  )
})

import { Badge, Card, Group, Stack, Text, Title, useComputedColorScheme } from '@mantine/core'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, type SimulationNodeDatum } from 'd3-force'
import { useMemo, useRef, useState, type PointerEvent, type WheelEvent } from 'react'
import { noteHref, useGraph, type Graph } from '../api'

export const Route = createFileRoute('/graph')({ component: GraphPage })

const COLORS = ['violet', 'teal', 'orange', 'blue', 'pink', 'lime', 'cyan', 'grape', 'yellow', 'red']
const color = (groups: string[], group: string) => `var(--mantine-color-${COLORS[groups.indexOf(group) % COLORS.length]}-6)`

interface Node extends SimulationNodeDatum {
  id: string
  title: string
  group: string
  degree: number
}

/** A static layout: the simulation runs to rest once, so the graph never jitters while read. */
function layout(graph: Graph) {
  const degree = new Map<string, number>()
  for (const l of graph.links) for (const id of [l.source, l.target]) degree.set(id, (degree.get(id) ?? 0) + 1)
  const nodes: Node[] = graph.nodes.map((n) => ({ ...n, degree: degree.get(n.id) ?? 0 }))
  const links = graph.links.map((l) => ({ ...l }))
  forceSimulation(nodes)
    .force('link', forceLink<Node, { source: string; target: string }>(links).id((n) => n.id).distance(70))
    .force('charge', forceManyBody().strength(-180))
    .force('center', forceCenter(0, 0))
    .force('collide', forceCollide<Node>().radius((n) => radius(n) + 6))
    .stop()
    .tick(300)
  return { nodes, links: links as unknown as { source: Node; target: Node }[] }
}

const radius = (n: Node) => 5 + Math.min(n.degree, 12) * 1.2

function GraphPage() {
  const graph = useGraph()
  const navigate = useNavigate()
  const dark = useComputedColorScheme('light') === 'dark'
  const data = useMemo(() => (graph.data ? layout(graph.data) : null), [graph.data])
  const groups = useMemo(() => [...new Set(graph.data?.nodes.map((n) => n.group) ?? [])].sort(), [graph.data])
  const [hover, setHover] = useState<string | null>(null)
  const [view, setView] = useState({ x: 0, y: 0, k: 1 })
  const drag = useRef<{ x: number; y: number } | null>(null)

  if (!data) return <Text c="dimmed">Loading…</Text>
  const xs = data.nodes.map((n) => n.x ?? 0)
  const ys = data.nodes.map((n) => n.y ?? 0)
  const pad = 60
  const box = data.nodes.length
    ? [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) - Math.min(...xs) + 2 * pad, Math.max(...ys) - Math.min(...ys) + 2 * pad]
    : [-100, -100, 200, 200]
  const near = new Set<string>()
  if (hover) {
    near.add(hover)
    for (const l of data.links) {
      if (l.source.id === hover) near.add(l.target.id)
      if (l.target.id === hover) near.add(l.source.id)
    }
  }
  const dim = (id: string) => (hover && !near.has(id) ? 0.15 : 1)

  const onWheel = (e: WheelEvent) => setView((v) => ({ ...v, k: Math.min(4, Math.max(0.3, v.k * (e.deltaY < 0 ? 1.1 : 0.9))) }))
  const onDown = (e: PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY }
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
  }
  const onMove = (e: PointerEvent) => {
    if (!drag.current) return
    const [dx, dy] = [e.clientX - drag.current.x, e.clientY - drag.current.y]
    drag.current = { x: e.clientX, y: e.clientY }
    setView((v) => ({ ...v, x: v.x + dx / v.k, y: v.y + dy / v.k }))
  }

  return (
    <Stack gap="md">
      <Group justify="space-between">
        <Title order={3}>Graph</Title>
        <Group gap={6}>
          {groups.map((g) => (
            <Badge key={g} variant="dot" color={COLORS[groups.indexOf(g) % COLORS.length]}>
              {g}
            </Badge>
          ))}
        </Group>
      </Group>
      <Card withBorder p={0} style={{ overflow: 'hidden' }}>
        <svg
          viewBox={box.join(' ')}
          style={{ width: '100%', height: 'calc(100vh - 200px)', cursor: drag.current ? 'grabbing' : 'grab', touchAction: 'none' }}
          onWheel={onWheel}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={() => (drag.current = null)}
        >
          <g transform={`scale(${view.k}) translate(${view.x} ${view.y})`}>
            {data.links.map((l, i) => (
              <line
                key={i}
                x1={l.source.x}
                y1={l.source.y}
                x2={l.target.x}
                y2={l.target.y}
                stroke={dark ? '#555' : '#ccc'}
                strokeWidth={1}
                opacity={hover ? (l.source.id === hover || l.target.id === hover ? 1 : 0.1) : 0.8}
              />
            ))}
            {data.nodes.map((n) => (
              <g
                key={n.id}
                transform={`translate(${n.x} ${n.y})`}
                opacity={dim(n.id)}
                style={{ cursor: 'pointer' }}
                onPointerEnter={() => setHover(n.id)}
                onPointerLeave={() => setHover(null)}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => navigate({ to: noteHref(n.id) })}
              >
                <circle r={radius(n)} fill={color(groups, n.group)} />
                <text y={radius(n) + 12} textAnchor="middle" fontSize={11} fill={dark ? '#ddd' : '#333'} style={{ pointerEvents: 'none' }}>
                  {n.title}
                </text>
              </g>
            ))}
          </g>
        </svg>
      </Card>
      <Text size="xs" c="dimmed">
        {data.nodes.length} notes, {data.links.length} links. Scroll to zoom, drag to move, click a note to open it.
      </Text>
    </Stack>
  )
}

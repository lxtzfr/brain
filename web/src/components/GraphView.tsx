import { useComputedColorScheme } from '@mantine/core'
import { useElementSize } from '@mantine/hooks'
import { useNavigate } from '@tanstack/react-router'
import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from 'd3-force'
import { useMemo, useRef, useState, type PointerEvent, type WheelEvent } from 'react'
import { groupColor, noteHref, type Graph } from '../api'

interface Node extends SimulationNodeDatum {
  id: string
  title: string
  group: string
  degree: number
}
interface Edge {
  source: Node
  target: Node
}

/** The notes within one link of `focus` (both directions), or the whole graph. */
function neighborhood(graph: Graph, focus?: string): Graph {
  if (!focus) return graph
  const keep = new Set([focus])
  for (const l of graph.links) {
    if (l.source === focus) keep.add(l.target)
    if (l.target === focus) keep.add(l.source)
  }
  return { nodes: graph.nodes.filter((n) => keep.has(n.id)), links: graph.links.filter((l) => keep.has(l.source) && keep.has(l.target)) }
}

/** A static layout: the simulation runs to rest once, so the graph never jitters while read. */
function layout(graph: Graph) {
  const degree = new Map<string, number>()
  for (const l of graph.links) for (const id of [l.source, l.target]) degree.set(id, (degree.get(id) ?? 0) + 1)
  const nodes: Node[] = graph.nodes.map((n) => ({ ...n, degree: degree.get(n.id) ?? 0 }))
  const links = graph.links.map((l) => ({ ...l }))
  forceSimulation(nodes)
    .force('link', forceLink<Node, { source: string; target: string }>(links).id((n) => n.id).distance(60).strength(0.6))
    .force('charge', forceManyBody().strength(-160))
    // Unlinked notes drift towards the middle instead of the edges.
    .force('x', forceX(0).strength(0.05))
    .force('y', forceY(0).strength(0.05))
    .force('center', forceCenter(0, 0))
    .force('collide', forceCollide<Node>().radius((n) => radius(n) + 8))
    .stop()
    .tick(320)
  return { nodes, links: links as unknown as Edge[] }
}

const radius = (n: Node) => 4 + Math.sqrt(n.degree) * 2.6

export interface GraphViewProps {
  graph: Graph
  /** Only this note and its neighbours, the note highlighted. */
  focus?: string
  height: number | string
  /** Notes to light up (a search), the rest dimmed. */
  highlight?: Set<string> | null
  hidden?: Set<string>
  labels?: 'all' | 'auto'
}

/** The links between notes: hover shows a note's neighbours, a click opens it; scroll zooms, a drag moves. */
export function GraphView({ graph, focus, height, highlight = null, hidden, labels = 'auto' }: GraphViewProps) {
  const navigate = useNavigate()
  const dark = useComputedColorScheme('light') === 'dark'
  const data = useMemo(() => {
    const shown = neighborhood(graph, focus)
    const visible = hidden?.size ? { nodes: shown.nodes.filter((n) => !hidden.has(n.group)), links: shown.links } : shown
    const ids = new Set(visible.nodes.map((n) => n.id))
    return layout({ nodes: visible.nodes, links: visible.links.filter((l) => ids.has(l.source) && ids.has(l.target)) })
  }, [graph, focus, hidden])
  const [hover, setHover] = useState<string | null>(null)
  const [view, setView] = useState({ x: 0, y: 0, k: 1 })
  const { ref, ...size } = useElementSize<HTMLDivElement>()
  // `note`: the node pressed. The SVG captures the pointer to drag, so the click never reaches the node itself.
  const drag = useRef<{ x: number; y: number; moved: boolean; note: string | null } | null>(null)

  const xs = data.nodes.map((n) => n.x ?? 0)
  const ys = data.nodes.map((n) => n.y ?? 0)
  // One layout unit is one pixel, zoomed out only to fit a graph larger than the view: text stays at its size.
  const pad = 40
  const [x0, x1, y0, y1] = data.nodes.length ? [Math.min(...xs) - pad, Math.max(...xs) + pad, Math.min(...ys) - pad, Math.max(...ys) + pad] : [-100, 100, -100, 100]
  const [cw, ch] = [size.width || 800, size.height || 500]
  const fit = Math.min(1, cw / (x1 - x0), ch / (y1 - y0))
  const [w, h] = [cw / fit, ch / fit]
  const box = [(x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - h / 2, w, h]
  const near = useMemo(() => {
    const ids = new Set<string>()
    if (!hover) return ids
    ids.add(hover)
    for (const l of data.links) {
      if (l.source.id === hover) ids.add(l.target.id)
      if (l.target.id === hover) ids.add(l.source.id)
    }
    return ids
  }, [hover, data])
  const lit = (id: string) => (hover ? near.has(id) : highlight ? highlight.has(id) : true)
  const showLabel = (n: Node) => labels === 'all' || near.has(n.id) || n.id === focus || n.degree >= 3 || view.k > 1.6 || data.nodes.length <= 24

  const onWheel = (e: WheelEvent) => setView((v) => ({ ...v, k: Math.min(5, Math.max(0.4, v.k * (e.deltaY < 0 ? 1.12 : 0.89))) }))
  const onDown = (e: PointerEvent) => {
    const note = (e.target as Element).closest('[data-note]')?.getAttribute('data-note') ?? null
    drag.current = { x: e.clientX, y: e.clientY, moved: false, note }
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
  }
  const onUp = () => {
    const { moved = true, note = null } = drag.current ?? {}
    drag.current = null
    if (!moved && note) navigate({ to: noteHref(note) })
  }
  const onMove = (e: PointerEvent) => {
    if (!drag.current) return
    const [dx, dy] = [e.clientX - drag.current.x, e.clientY - drag.current.y]
    if (Math.abs(dx) + Math.abs(dy) > 2) drag.current.moved = true
    drag.current = { ...drag.current, x: e.clientX, y: e.clientY }
    setView((v) => ({ ...v, x: v.x + dx / v.k, y: v.y + dy / v.k }))
  }
  const edge = dark ? 'rgba(255,255,255,0.14)' : 'rgba(20,22,30,0.14)'
  const edgeLit = dark ? 'rgba(160,172,255,0.75)' : 'rgba(64,83,205,0.6)'
  const label = dark ? '#c9ccd3' : '#3b3e46'

  return (
    <div ref={ref} style={{ height }}>
    <svg
      viewBox={box.join(' ')}
      style={{ width: '100%', height: '100%', display: 'block', cursor: 'grab', touchAction: 'none', userSelect: 'none' }}
      onWheel={onWheel}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => (drag.current = null)}
      onDoubleClick={() => setView({ x: 0, y: 0, k: 1 })}
    >
      {/* The layout is centred on 0,0: scaling there zooms around the middle of the graph. */}
      <g transform={`scale(${view.k}) translate(${view.x} ${view.y})`}>
        {data.links.map((l, i) => {
          const on = hover ? l.source.id === hover || l.target.id === hover : false
          return (
            <line
              key={i}
              x1={l.source.x}
              y1={l.source.y}
              x2={l.target.x}
              y2={l.target.y}
              stroke={on ? edgeLit : edge}
              strokeWidth={on ? 1.6 : 1}
              opacity={lit(l.source.id) && lit(l.target.id) ? 1 : 0.25}
              style={{ transition: 'opacity 150ms' }}
            />
          )
        })}
        {data.nodes.map((n) => {
          const r = radius(n)
          const color = `var(--mantine-color-${groupColor(n.group)}-${dark ? 4 : 6})`
          return (
            <g
              key={n.id}
              data-note={n.id}
              transform={`translate(${n.x} ${n.y})`}
              opacity={lit(n.id) ? 1 : 0.18}
              style={{ cursor: 'pointer', transition: 'opacity 150ms' }}
              onPointerEnter={() => setHover(n.id)}
              onPointerLeave={() => setHover(null)}
            >
              {(n.id === focus || n.id === hover) && <circle r={r + 5} fill={color} opacity={0.22} />}
              <circle r={r} fill={color} stroke={dark ? '#0c0d0f' : '#fff'} strokeWidth={1.5} />
              {showLabel(n) && (
                <text
                  y={r + 12}
                  textAnchor="middle"
                  fontSize={n.id === focus ? 12 : 10.5}
                  fontWeight={n.id === focus || n.id === hover ? 600 : 450}
                  fill={label}
                  style={{ pointerEvents: 'none', paintOrder: 'stroke', stroke: dark ? '#0c0d0f' : '#fff', strokeWidth: 3, strokeLinejoin: 'round' }}
                >
                  {n.title.length > 28 ? `${n.title.slice(0, 26)}…` : n.title}
                </text>
              )}
            </g>
          )
        })}
      </g>
    </svg>
    </div>
  )
}

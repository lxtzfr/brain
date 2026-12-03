import { Badge, Box, Group, Text, TextInput } from '@mantine/core'
import { IconSearch } from '@tabler/icons-react'
import { createFileRoute } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { groupColor, useGraph } from '../api'
import { GraphView } from '../components/GraphView'

export const Route = createFileRoute('/graph')({ component: GraphPage })

/** Every note and link, full screen: a search lights matching notes, a folder chip hides or shows its notes. */
function GraphPage() {
  const graph = useGraph()
  const [q, setQ] = useState('')
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const groups = useMemo(() => [...new Set(graph.data?.nodes.map((n) => n.group) ?? [])].sort(), [graph.data])
  const highlight = useMemo(() => {
    const words = q.trim().toLowerCase()
    if (!words || !graph.data) return null
    return new Set(graph.data.nodes.filter((n) => `${n.title} ${n.id}`.toLowerCase().includes(words)).map((n) => n.id))
  }, [q, graph.data])
  const toggle = (g: string) => setHidden((h) => (h.has(g) ? new Set([...h].filter((x) => x !== g)) : new Set([...h, g])))

  return (
    <Box pos="relative" h="100vh" style={{ overflow: 'hidden' }}>
      {graph.data && <GraphView graph={graph.data} height="100vh" highlight={highlight} hidden={hidden} />}
      <Box pos="absolute" top={20} left={24} right={24} style={{ pointerEvents: 'none' }}>
        <Group justify="space-between" align="flex-start">
          <div className="panel" style={{ pointerEvents: 'auto', padding: '10px 14px', backdropFilter: 'blur(8px)' }}>
            <Text fw={650}>Graph</Text>
            <Text size="xs" className="muted">
              {graph.data ? `${graph.data.nodes.length} notes · ${graph.data.links.length} links` : 'Loading…'}
            </Text>
          </div>
          <Group gap="xs" style={{ pointerEvents: 'auto' }}>
            <TextInput size="sm" radius="xl" w={220} placeholder="Highlight notes" leftSection={<IconSearch size={15} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} />
          </Group>
        </Group>
      </Box>
      <Box pos="absolute" bottom={20} left={24} right={24} style={{ pointerEvents: 'none' }}>
        <Group justify="space-between" align="flex-end">
          <Group gap={6} style={{ pointerEvents: 'auto' }}>
            {groups.map((g) => (
              <Badge
                key={g}
                component="button"
                variant={hidden.has(g) ? 'outline' : 'light'}
                color={groupColor(g)}
                size="lg"
                radius="xl"
                tt="none"
                fw={500}
                style={{ cursor: 'pointer', opacity: hidden.has(g) ? 0.5 : 1 }}
                onClick={() => toggle(g)}
              >
                {g === 'root' ? 'top level' : g}
              </Badge>
            ))}
          </Group>
          <Text size="xs" c="dimmed">
            Scroll to zoom · drag to move · double-click to reset · click a note to open it
          </Text>
        </Group>
      </Box>
    </Box>
  )
}

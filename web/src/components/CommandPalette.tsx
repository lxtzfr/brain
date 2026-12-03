import { Badge, Group, Text, useMantineColorScheme } from '@mantine/core'
import { Spotlight, spotlight } from '@mantine/spotlight'
import { IconAffiliate, IconBolt, IconFileText, IconFolders, IconHome, IconMoonStars, IconPencilPlus, IconPlugConnected, IconRefresh, IconSearch } from '@tabler/icons-react'
import { useNavigate } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { ago, groupColor, groupOf, noteHref, useCapture, useNotes, useRunJob, useSearch } from '../api'

interface Item {
  id: string
  label: string
  description?: string
  icon: ReactNode
  right?: ReactNode
  run: () => void
}

/**
 * Ctrl/⌘ K: find a note (the brain's own search, by path, title, tags, summary and body), jump to a page, capture
 * the typed text, run the sync now.
 */
export function CommandPalette() {
  const [query, setQuery] = useState('')
  const navigate = useNavigate()
  const notes = useNotes()
  const hits = useSearch(query)
  const capture = useCapture()
  const runJob = useRunJob()
  const { toggleColorScheme } = useMantineColorScheme()
  const q = query.trim()

  const go = (to: string) => () => navigate({ to })
  const noteItem = (n: { rel: string; title: string; summary: string }, right?: ReactNode): Item => ({
    id: n.rel,
    label: n.title,
    description: n.summary || n.rel,
    icon: <IconFileText size={18} color={`var(--mantine-color-${groupColor(groupOf(n.rel))}-5)`} />,
    right,
    run: go(noteHref(n.rel)),
  })

  const pages: Item[] = [
    { id: 'home', label: 'Home', icon: <IconHome size={18} />, run: go('/') },
    { id: 'notes', label: 'All notes', icon: <IconSearch size={18} />, run: go('/notes') },
    { id: 'graph', label: 'Graph', icon: <IconAffiliate size={18} />, run: go('/graph') },
    { id: 'projects', label: 'Projects', icon: <IconFolders size={18} />, run: go('/projects') },
    { id: 'sources', label: 'Sources', icon: <IconPlugConnected size={18} />, run: go('/sources') },
  ]
  const actions: Item[] = [
    { id: 'sync', label: 'Pull and save now', description: 'Bring in what other machines pushed, push what changed here', icon: <IconRefresh size={18} />, run: () => runJob.mutate('sync') },
    { id: 'theme', label: 'Switch light / dark', icon: <IconMoonStars size={18} />, run: toggleColorScheme },
  ]
  const matches = (item: Item) => item.label.toLowerCase().includes(q.toLowerCase())

  const groups: { title: string; items: Item[] }[] = q
    ? [
        { title: 'Notes', items: (hits.data ?? []).slice(0, 8).map((h) => noteItem(h)) },
        {
          title: 'Capture',
          items: [
            {
              id: 'capture',
              label: `Capture “${q.length > 60 ? `${q.slice(0, 60)}…` : q}”`,
              description: "Into today's inbox, filed at the next tidying",
              icon: <IconPencilPlus size={18} />,
              run: () => capture.mutate(q),
            },
          ],
        },
        { title: 'Go to', items: [...pages, ...actions].filter(matches) },
      ]
    : [
        {
          title: 'Recent notes',
          items: [...(notes.data ?? [])]
            .sort((a, b) => b.modified - a.modified)
            .slice(0, 5)
            .map((n) => noteItem(n, <Text size="xs" c="dimmed">{ago(n.modified)}</Text>)),
        },
        { title: 'Go to', items: pages },
        { title: 'Actions', items: actions },
      ]

  return (
    <Spotlight.Root query={query} onQueryChange={setQuery} shortcut={['mod + K', '/']} scrollable maxHeight={480} radius="lg">
      <Spotlight.Search placeholder="Search notes, jump to a page, capture an idea…" leftSection={<IconSearch size={18} stroke={1.6} />} />
      <Spotlight.ActionsList>
        {groups
          .filter((g) => g.items.length)
          .map((g) => (
            <Spotlight.ActionsGroup key={g.title} label={g.title}>
              {g.items.map((item) => (
                <Spotlight.Action key={item.id} onClick={item.run}>
                  <Group wrap="nowrap" w="100%" gap="sm">
                    {item.icon}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <Text size="sm" fw={500} truncate>
                        {item.label}
                      </Text>
                      {item.description && (
                        <Text size="xs" c="dimmed" truncate>
                          {item.description}
                        </Text>
                      )}
                    </div>
                    {item.right}
                  </Group>
                </Spotlight.Action>
              ))}
            </Spotlight.ActionsGroup>
          ))}
      </Spotlight.ActionsList>
      <Spotlight.Footer>
        <Group gap="md">
          <Hint keys="↑↓" text="move" />
          <Hint keys="↵" text="open" />
          <Hint keys="esc" text="close" />
          <Group gap={4} ml="auto">
            <IconBolt size={12} />
            <Text size="xs" c="dimmed">
              search matches words: try the notes' language
            </Text>
          </Group>
        </Group>
      </Spotlight.Footer>
    </Spotlight.Root>
  )
}

function Hint({ keys, text }: { keys: string; text: string }) {
  return (
    <Group gap={4}>
      <Badge size="xs" variant="default" radius="sm">
        {keys}
      </Badge>
      <Text size="xs" c="dimmed">
        {text}
      </Text>
    </Group>
  )
}

export const openPalette = () => spotlight.open()

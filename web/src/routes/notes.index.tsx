import { Badge, Box, Group, SegmentedControl, Stack, Text, TextInput, ThemeIcon, UnstyledButton } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { IconFileText, IconSearch } from '@tabler/icons-react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { ago, groupColor, groupOf, noteHref, useNotes, useNow, useSearch } from '../api'
import { Empty, Page } from '../components/Page'

export const Route = createFileRoute('/notes/')({
  validateSearch: (search: Record<string, unknown>): { q?: string } => (typeof search.q === 'string' && search.q ? { q: search.q } : {}),
  component: NotesPage,
})

interface Row {
  rel: string
  title: string
  summary: string
  tags?: string[]
  modified?: number
  snippet?: string
}

function NotesPage() {
  const { q = '' } = Route.useSearch()
  const navigate = useNavigate({ from: '/notes/' })
  const [text, setText] = useState(q)
  const [debounced] = useDebouncedValue(text.trim(), 200)
  // The URL follows the search, so a search can be bookmarked and the back button undoes it.
  useEffect(() => {
    if (debounced !== q) navigate({ search: { q: debounced || undefined }, replace: true })
  }, [debounced])
  const notes = useNotes()
  const hits = useSearch(debounced)
  const now = useNow()
  const [group, setGroup] = useState('all')
  const [sort, setSort] = useState('recent')
  const all = notes.data ?? []
  const groups = [...new Set(all.map((n) => groupOf(n.rel)))].sort()

  let rows: Row[]
  if (debounced) rows = hits.data ?? []
  else {
    rows = all.filter((n) => group === 'all' || groupOf(n.rel) === group)
    rows = [...rows].sort((a, b) => (sort === 'recent' ? (b.modified ?? 0) - (a.modified ?? 0) : a.title.localeCompare(b.title)))
  }

  return (
    <Page title="Notes" subtitle={`${all.length} notes in your brain`}>
      <TextInput
        size="md"
        radius="md"
        placeholder="Search titles, tags, summaries and text, in the notes' language"
        leftSection={<IconSearch size={18} stroke={1.6} />}
        value={text}
        onChange={(e) => setText(e.currentTarget.value)}
        autoFocus
        mb="lg"
      />
      {!debounced && (
        <Group justify="space-between" mb="sm" gap="sm">
          <Group gap={6}>
            {['all', ...groups].map((g) => (
              <Badge
                key={g}
                component="button"
                onClick={() => setGroup(g)}
                variant={group === g ? 'filled' : 'light'}
                color={g === 'all' ? 'dark' : groupColor(g)}
                size="lg"
                radius="xl"
                tt="none"
                fw={500}
                style={{ cursor: 'pointer', border: 'none' }}
              >
                {g === 'all' ? 'Everything' : g === 'root' ? 'top level' : g} ·{g === 'all' ? all.length : all.filter((n) => groupOf(n.rel) === g).length}
              </Badge>
            ))}
          </Group>
          <SegmentedControl size="xs" radius="md" value={sort} onChange={setSort} data={[{ value: 'recent', label: 'Recent' }, { value: 'title', label: 'A–Z' }]} />
        </Group>
      )}
      {debounced && (
        <Text size="sm" className="muted" mb="sm">
          {hits.isFetching && !hits.data ? 'Searching…' : `${rows.length} note${rows.length === 1 ? '' : 's'} match “${debounced}”`}
        </Text>
      )}
      {rows.length === 0 ? (
        <Empty>{debounced ? 'Nothing matches. Search matches words: try synonyms, or the notes’ language.' : notes.isLoading ? 'Loading…' : 'No note here.'}</Empty>
      ) : (
        <Box className="panel" p={6}>
          <Stack gap={0}>
            {rows.map((n) => (
              <UnstyledButton key={n.rel} component={Link} to={noteHref(n.rel)} className="row" px="sm" py={10}>
                <Group gap="md" wrap="nowrap" align="flex-start">
                  <ThemeIcon size={30} radius="md" variant="light" color={groupColor(groupOf(n.rel))} mt={2}>
                    <IconFileText size={16} stroke={1.6} />
                  </ThemeIcon>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Group gap={8} wrap="nowrap">
                      <Text size="sm" fw={600} truncate>
                        {n.title}
                      </Text>
                      <Text size="xs" c="dimmed" truncate>
                        {n.rel}
                      </Text>
                      {n.modified && (
                        <Text size="xs" c="dimmed" ml="auto" style={{ whiteSpace: 'nowrap' }}>
                          {ago(n.modified, now)}
                        </Text>
                      )}
                    </Group>
                    {n.summary && (
                      <Text size="sm" className="muted" lineClamp={1}>
                        {n.summary}
                      </Text>
                    )}
                    {n.snippet && (
                      <Text size="xs" c="dimmed" fs="italic" lineClamp={1} mt={2}>
                        “{n.snippet}”
                      </Text>
                    )}
                    {n.tags && n.tags.length > 0 && (
                      <Group gap={4} mt={6}>
                        {n.tags.map((t) => (
                          <Badge key={t} size="xs" variant="default" radius="sm" tt="none" fw={450}>
                            #{t}
                          </Badge>
                        ))}
                      </Group>
                    )}
                  </div>
                </Group>
              </UnstyledButton>
            ))}
          </Stack>
        </Box>
      )}
    </Page>
  )
}

import { Card, Chip, Group, Stack, Text, TextInput, Title } from '@mantine/core'
import { IconSearch } from '@tabler/icons-react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { useNotes, useSearch } from '../api'
import { NoteList } from '../components/NoteList'

export const Route = createFileRoute('/notes/')({
  validateSearch: (search: Record<string, unknown>): { q?: string } => (typeof search.q === 'string' && search.q ? { q: search.q } : {}),
  component: NotesPage,
})

const folderOf = (rel: string) => (rel.includes('/') ? rel.split('/')[0]! : '(root)')

function NotesPage() {
  const { q = '' } = Route.useSearch()
  const navigate = useNavigate({ from: '/notes/' })
  const [text, setText] = useState(q)
  useEffect(() => setText(q), [q])
  const notes = useNotes()
  const hits = useSearch(q)
  const [folder, setFolder] = useState<string>('all')
  const all = notes.data ?? []
  const folders = [...new Set(all.map((n) => folderOf(n.rel)))].sort()
  const shown = folder === 'all' ? all : all.filter((n) => folderOf(n.rel) === folder)
  return (
    <Stack gap="md">
      <Title order={3}>Notes</Title>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          navigate({ search: { q: text.trim() || undefined } })
        }}
      >
        <TextInput
          placeholder="Words from a title, tag, summary or body, in the notes' language"
          leftSection={<IconSearch size={16} />}
          value={text}
          onChange={(e) => setText(e.currentTarget.value)}
        />
      </form>
      {q ? (
        <Card withBorder>
          <Text size="sm" c="dimmed" mb="sm">
            {hits.isLoading ? 'Searching…' : `${hits.data?.length ?? 0} notes match “${q}”`}
          </Text>
          <NoteList
            notes={(hits.data ?? []).map((h) => ({ ...h, extra: h.snippet ? <Text size="xs" fs="italic">{h.snippet}</Text> : null }))}
            empty="Nothing matches: try other words, synonyms, or the notes' language."
          />
        </Card>
      ) : (
        <Card withBorder>
          <Chip.Group value={folder} onChange={(v) => setFolder(v as string)}>
            <Group gap="xs" mb="md">
              <Chip value="all" size="xs">
                all ({all.length})
              </Chip>
              {folders.map((f) => (
                <Chip key={f} value={f} size="xs">
                  {f} ({all.filter((n) => folderOf(n.rel) === f).length})
                </Chip>
              ))}
            </Group>
          </Chip.Group>
          <NoteList notes={shown} empty={notes.isLoading ? 'Loading…' : 'No note yet.'} />
        </Card>
      )}
    </Stack>
  )
}

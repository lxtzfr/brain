import { Alert, Anchor, Badge, Breadcrumbs, Card, Grid, Group, Stack, Table, Text, Title, Tooltip } from '@mantine/core'
import { IconExternalLink } from '@tabler/icons-react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useNote } from '../api'
import { Markdown } from '../components/Markdown'
import { NoteList } from '../components/NoteList'

export const Route = createFileRoute('/notes/$')({ component: NotePage })

// Shown as badges, or not at all (the title is the heading, the summary under it).
const HIDDEN = new Set(['summary', 'title', 'tags'])

function NotePage() {
  const { _splat: rel = '' } = Route.useParams()
  const note = useNote(rel)
  if (note.isError) return <Alert color="red">{note.error.message}</Alert>
  const n = note.data
  if (!n) return <Text c="dimmed">Loading…</Text>
  const fields = Object.entries(n.data).filter(([k]) => !HIDDEN.has(k))
  // Opens the file in the editor registered for vscode:// links, when there is one.
  const editUrl = `vscode://file/${n.file.replaceAll('\\', '/')}`
  return (
    <Stack gap="md">
      <Breadcrumbs>
        {n.rel.split('/').map((part, i, parts) =>
          i === 0 && parts.length > 1 ? (
            <Anchor key={i} component={Link} to="/notes" size="sm">
              {part}
            </Anchor>
          ) : (
            <Text key={i} size="sm">
              {part}
            </Text>
          ),
        )}
      </Breadcrumbs>
      <Group justify="space-between" align="flex-start">
        <div>
          <Title order={2}>{n.title}</Title>
          {n.summary && <Text c="dimmed">{n.summary}</Text>}
          <Group gap={4} mt={6}>
            {n.tags.map((t) => (
              <Badge key={t} variant="light">
                {t}
              </Badge>
            ))}
          </Group>
        </div>
        <Tooltip label={n.file}>
          <Anchor href={editUrl} size="sm">
            <Group gap={4}>
              Edit <IconExternalLink size={14} />
            </Group>
          </Anchor>
        </Tooltip>
      </Group>
      <Grid>
        <Grid.Col span={{ base: 12, md: 8 }}>
          <Card withBorder>
            <Markdown text={n.body} />
          </Card>
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 4 }}>
          <Stack gap="md">
            {fields.length > 0 && (
              <Card withBorder>
                <Table>
                  <Table.Tbody>
                    {fields.map(([k, v]) => (
                      <Table.Tr key={k}>
                        <Table.Td c="dimmed">{k}</Table.Td>
                        <Table.Td style={{ wordBreak: 'break-all' }}>{Array.isArray(v) ? v.join(', ') : String(v)}</Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </Card>
            )}
            <Card withBorder>
              <Title order={6} mb="xs">
                Linked from
              </Title>
              <NoteList notes={n.backlinks} empty="No note links here." />
            </Card>
          </Stack>
        </Grid.Col>
      </Grid>
    </Stack>
  )
}

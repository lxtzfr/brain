import { ActionIcon, Alert, Anchor, Badge, Box, CopyButton, Grid, Group, Stack, Text, Title, Tooltip, UnstyledButton } from '@mantine/core'
import { IconAlertTriangle, IconArrowLeft, IconArrowRight, IconCheck, IconCopy, IconExternalLink } from '@tabler/icons-react'
import { Link, createFileRoute } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { ago, groupColor, groupOf, noteHref, useGraph, useLint, useNote, useNotes, useNow, type NoteLink } from '../api'
import { GraphView } from '../components/GraphView'
import { Markdown } from '../components/Markdown'
import { Empty, Section } from '../components/Page'

export const Route = createFileRoute('/notes/$')({ component: NotePage })

// Shown elsewhere on the page (title, lede, tags) or not worth a line.
const HIDDEN = new Set(['summary', 'title', 'tags', 'type', 'status', 'updated'])
const STATUS_COLORS: Record<string, string> = { active: 'teal', paused: 'yellow', idea: 'blue', done: 'gray', archived: 'gray' }

function NotePage() {
  const { _splat: rel = '' } = Route.useParams()
  const note = useNote(rel)
  const graph = useGraph()
  const notes = useNotes()
  const lint = useLint()
  const now = useNow()
  if (note.isError) {
    return (
      <Box maw={760} mx="auto" p={40}>
        <Alert color="red" title="No such note" icon={<IconAlertTriangle />}>
          {note.error.message}. <Anchor component={Link} to="/notes">All notes</Anchor>
        </Alert>
      </Box>
    )
  }
  const n = note.data
  if (!n) return null
  const fields = Object.entries(n.data).filter(([k]) => !HIDDEN.has(k))
  const byRel = new Map((notes.data ?? []).map((x) => [x.rel, x]))
  const outgoing: NoteLink[] = (graph.data?.links ?? [])
    .filter((l) => l.source === rel)
    .map((l) => byRel.get(l.target))
    .filter((x) => x !== undefined)
    .map((x) => ({ rel: x.rel, title: x.title, summary: x.summary }))
  const issues = (lint.data ?? []).filter((i) => i.rel === rel)
  const crumbs = rel.split('/')
  const editUrl = `vscode://file/${n.file.replaceAll('\\', '/')}`

  return (
    <Grid gap={0} style={{ minHeight: '100vh' }}>
      <Grid.Col span={{ base: 12, lg: 8.5 }}>
        <Box maw={820} mx="auto" px={{ base: 'md', sm: 48 }} py={{ base: 'md', sm: 40 }}>
          <Group justify="space-between" mb="lg" wrap="nowrap">
            <Group gap={6} wrap="nowrap" style={{ minWidth: 0 }}>
              <span style={{ width: 8, height: 8, borderRadius: 8, flexShrink: 0, background: `var(--mantine-color-${groupColor(groupOf(rel))}-5)` }} />
              <Text size="sm" c="dimmed" truncate>
                {crumbs.join(' / ')}
              </Text>
            </Group>
            <Group gap={4} wrap="nowrap">
              <CopyButton value={n.file}>
                {({ copied, copy }) => (
                  <Tooltip label={copied ? 'Copied' : 'Copy the file path'}>
                    <ActionIcon variant="subtle" color="gray" onClick={copy} aria-label="Copy the file path">
                      {copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
                    </ActionIcon>
                  </Tooltip>
                )}
              </CopyButton>
              <Tooltip label="Open in VS Code">
                <ActionIcon component="a" href={editUrl} variant="subtle" color="gray" aria-label="Open in VS Code">
                  <IconExternalLink size={16} />
                </ActionIcon>
              </Tooltip>
            </Group>
          </Group>

          <Title order={1} fz={34} lts="-0.025em" lh={1.15}>
            {n.title}
          </Title>
          {n.summary && (
            <Text fz="lg" className="muted" mt={10} lh={1.5}>
              {n.summary}
            </Text>
          )}
          <Group gap={6} mt="md">
            {typeof n.data.status === 'string' && (
              <Badge variant="light" color={STATUS_COLORS[n.data.status] ?? 'gray'} radius="sm">
                {n.data.status}
              </Badge>
            )}
            {typeof n.data.type === 'string' && (
              <Badge variant="default" radius="sm" tt="none" fw={500}>
                {n.data.type}
              </Badge>
            )}
            {n.tags.map((t) => (
              <Badge key={t} variant="default" radius="sm" tt="none" fw={450}>
                #{t}
              </Badge>
            ))}
            <Text size="xs" c="dimmed" ml={4}>
              {n.data.updated ? `updated ${String(n.data.updated)} · ` : ''}saved {ago(n.modified, now)}
            </Text>
          </Group>

          {issues.length > 0 && (
            <Alert mt="lg" color={issues.some((i) => i.level === 'error') ? 'red' : 'yellow'} variant="light" icon={<IconAlertTriangle size={18} />} radius="md">
              {issues.map((i, k) => (
                <Text key={k} size="sm">
                  {i.message}
                </Text>
              ))}
            </Alert>
          )}

          <Box mt={32}>
            {n.body.trim() ? <Markdown text={n.body} /> : <Empty>This note has no text yet.</Empty>}
          </Box>
        </Box>
      </Grid.Col>

      <Grid.Col span={{ base: 12, lg: 3.5 }} style={{ borderLeft: '1px solid var(--app-border)' }}>
        <Stack gap={28} p={{ base: 'md', sm: 28 }} pt={{ lg: 44 }} style={{ position: 'sticky', top: 0 }}>
          {graph.data && (
            <Section title="Neighbourhood">
              <Box className="panel" style={{ overflow: 'hidden' }}>
                <GraphView graph={graph.data} focus={rel} height={220} labels="all" />
              </Box>
            </Section>
          )}
          <LinkList title="Linked from" icon={<IconArrowLeft size={13} />} links={n.backlinks} empty="No note links here yet." />
          <LinkList title="Links to" icon={<IconArrowRight size={13} />} links={outgoing} empty="This note links to no other." />
          {fields.length > 0 && (
            <Section title="Properties">
              <Stack gap={6}>
                {fields.map(([k, v]) => (
                  <Group key={k} gap="sm" wrap="nowrap" align="flex-start">
                    <Text size="xs" c="dimmed" w={70} style={{ flexShrink: 0 }} pt={1}>
                      {k}
                    </Text>
                    <Text size="sm" style={{ wordBreak: 'break-word' }}>
                      {Array.isArray(v) ? v.join(', ') : String(v)}
                    </Text>
                  </Group>
                ))}
              </Stack>
            </Section>
          )}
        </Stack>
      </Grid.Col>
    </Grid>
  )
}

function LinkList({ title, icon, links, empty }: { title: string; icon: ReactNode; links: NoteLink[]; empty: string }) {
  return (
    <Section
      title={
        <Group gap={4} component="span">
          {icon}
          {title} · {links.length}
        </Group>
      }
    >
      {links.length === 0 ? (
        <Text size="sm" c="dimmed">
          {empty}
        </Text>
      ) : (
        <Stack gap={2}>
          {links.map((l) => (
            <UnstyledButton key={l.rel} component={Link} to={noteHref(l.rel)} className="row" px={8} py={6}>
              <Group gap={8} wrap="nowrap">
                <span style={{ width: 6, height: 6, borderRadius: 6, flexShrink: 0, background: `var(--mantine-color-${groupColor(groupOf(l.rel))}-5)` }} />
                <Text size="sm" fw={500} truncate>
                  {l.title}
                </Text>
              </Group>
              {l.summary && (
                <Text size="xs" c="dimmed" lineClamp={1} pl={14}>
                  {l.summary}
                </Text>
              )}
            </UnstyledButton>
          ))}
        </Stack>
      )}
    </Section>
  )
}

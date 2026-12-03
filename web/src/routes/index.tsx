import { Alert, Anchor, Badge, Button, Card, Code, Group, SimpleGrid, Stack, Text, Textarea, Title } from '@mantine/core'
import { IconAlertTriangle, IconArrowUpCircle } from '@tabler/icons-react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { noteHref, useCapture, useLint, useNotes, useOverview, type Overview } from '../api'
import { JobsCard } from '../components/JobsCard'
import { Markdown } from '../components/Markdown'
import { NoteList } from '../components/NoteList'

export const Route = createFileRoute('/')({ component: OverviewPage })

function OverviewPage() {
  const overview = useOverview()
  const notes = useNotes()
  const o = overview.data
  if (overview.isError) return <Alert color="red">Daemon unreachable: {overview.error.message}</Alert>
  if (!o) return <Text c="dimmed">Loading…</Text>
  const recent = [...(notes.data ?? [])].sort((a, b) => b.modified - a.modified).slice(0, 8)
  return (
    <Stack gap="md">
      <Group justify="space-between">
        <div>
          <Title order={3}>Overview</Title>
          <Text size="sm" c="dimmed">
            {o.home} · brain {o.version}
          </Text>
        </div>
        {o.update.available && (
          <Badge size="lg" color="orange" leftSection={<IconArrowUpCircle size={14} />}>
            {o.update.latest} available: <Code>brain update</Code>
          </Badge>
        )}
      </Group>
      <Stats o={o} />
      <Capture />
      <JobsCard jobs={o.jobs} />
      {o.report && (
        <Card withBorder>
          <Title order={5} mb="xs">
            Last scheduled tidying <Text span size="sm" c="dimmed">({o.report.rel})</Text>
          </Title>
          <Markdown text={o.report.text} />
        </Card>
      )}
      <SimpleGrid cols={{ base: 1, md: 2 }}>
        <Card withBorder>
          <Title order={5} mb="xs">
            Recently changed
          </Title>
          <NoteList notes={recent} empty="No note yet." />
        </Card>
        <LintCard />
      </SimpleGrid>
    </Stack>
  )
}

function Stats({ o }: { o: Overview }) {
  const { status: s, git } = o
  const backup = !git
    ? { value: 'no git', hint: 'git init, then a private remote' }
    : !git.remote
      ? { value: 'local only', hint: `${git.dirty} unsaved files, no remote` }
      : { value: git.dirty + git.ahead === 0 ? 'saved' : `${git.dirty} unsaved`, hint: `${git.ahead} to push, ${git.behind} to pull` }
  const stats = [
    { label: 'Notes', value: String(s.notes), hint: <Anchor component={Link} to="/notes" size="xs">browse</Anchor> },
    { label: 'Inbox', value: String(s.inbox), hint: s.inbox ? 'captures waiting to be filed' : 'empty' },
    { label: 'Last tidied', value: s.lastGarden ?? 'never', hint: s.due ? `due: ${s.reasons.join(', ')}` : 'not due' },
    { label: 'Backup', value: backup.value, hint: backup.hint },
  ]
  return (
    <SimpleGrid cols={{ base: 2, md: 4 }}>
      {stats.map((stat) => (
        <Card key={stat.label} withBorder padding="sm">
          <Text size="xs" c="dimmed" tt="uppercase" fw={600}>
            {stat.label}
          </Text>
          <Text size="xl" fw={600}>
            {stat.value}
          </Text>
          <Text size="xs" c={stat.label === 'Last tidied' && s.due ? 'orange' : 'dimmed'}>
            {stat.hint}
          </Text>
        </Card>
      ))}
    </SimpleGrid>
  )
}

function Capture() {
  const [text, setText] = useState('')
  const capture = useCapture()
  return (
    <Card withBorder>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (text.trim()) capture.mutate(text, { onSuccess: () => setText('') })
        }}
      >
        <Group align="flex-end" wrap="nowrap">
          <Textarea
            style={{ flex: 1 }}
            label="Capture"
            description="A fact, a decision, an idea: it lands in today's inbox, the next tidying files it. Never a secret."
            autosize
            minRows={1}
            value={text}
            onChange={(e) => setText(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) e.currentTarget.form?.requestSubmit()
            }}
          />
          <Button type="submit" loading={capture.isPending} disabled={!text.trim()}>
            Save
          </Button>
        </Group>
      </form>
    </Card>
  )
}

function LintCard() {
  const lint = useLint()
  const issues = lint.data ?? []
  return (
    <Card withBorder>
      <Title order={5} mb="xs">
        Lint
      </Title>
      {issues.length === 0 ? (
        <Text c="dimmed" size="sm">
          No problem.
        </Text>
      ) : (
        <Stack gap={6}>
          {issues.slice(0, 30).map((i, n) => (
            <Group key={n} gap="xs" wrap="nowrap" align="flex-start">
              <IconAlertTriangle size={16} color={i.level === 'error' ? 'var(--mantine-color-red-6)' : 'var(--mantine-color-yellow-6)'} style={{ flexShrink: 0, marginTop: 2 }} />
              <Text size="sm">
                <Anchor component={Link} to={noteHref(i.rel)}>
                  {i.rel}
                </Anchor>
                : {i.message}
              </Text>
            </Group>
          ))}
        </Stack>
      )}
    </Card>
  )
}

import { ActionIcon, Anchor, Badge, Box, Button, Code, Collapse, Drawer, Grid, Group, Loader, ScrollArea, Stack, Text, Textarea, ThemeIcon, Tooltip, UnstyledButton } from '@mantine/core'
import { IconAlertTriangle, IconArrowUpCircle, IconChevronDown, IconCloudOff, IconCloudUpload, IconFileText, IconInbox, IconPlayerPlay, IconSparkles, IconTerminal2 } from '@tabler/icons-react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { ago, groupColor, groupOf, noteHref, useActivity, useCapture, useJobLog, useLint, useNotes, useNow, useOverview, useRunJob, type Commit, type Job, type Overview } from '../api'
import { Markdown } from '../components/Markdown'
import { Empty, Page, Section } from '../components/Page'
import { RemoteControl } from '../components/RemoteControl'

export const Route = createFileRoute('/')({ component: Home })

function greeting(date = new Date()) {
  const h = date.getHours()
  return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

function Home() {
  const overview = useOverview()
  const o = overview.data
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
  return (
    <Page title={greeting()} subtitle={o ? `${today} · ${o.status.notes} notes` : today}>
      <Stack gap={36}>
        <Composer />
        {overview.isError ? (
          <Attention items={[{ key: 'down', color: 'red', icon: <IconCloudOff size={16} />, text: `The daemon does not answer: ${overview.error.message}` }]} />
        ) : o ? (
          <AttentionFor o={o} />
        ) : null}
        <Grid gap={36}>
          <Grid.Col span={{ base: 12, md: 7 }}>
            <Stack gap={36}>
              <RecentNotes />
              {o?.report && <Report report={o.report} />}
            </Stack>
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 5 }}>
            <Stack gap={36}>
              <RemoteControl />
              {o && <Automations jobs={o.jobs} />}
              <Activity />
            </Stack>
          </Grid.Col>
        </Grid>
      </Stack>
    </Page>
  )
}

function Composer() {
  const [text, setText] = useState('')
  const capture = useCapture()
  const submit = () => text.trim() && capture.mutate(text, { onSuccess: () => setText('') })
  return (
    <Box className="panel" p="md" style={{ boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
      <Textarea
        variant="unstyled"
        placeholder="What should your brain remember? A fact, a decision, an idea…"
        autosize
        minRows={2}
        maxRows={8}
        size="md"
        value={text}
        onChange={(e) => setText(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit()
        }}
      />
      <Group justify="space-between" mt="xs" wrap="nowrap">
        <Text size="xs" className="muted">
          Lands in today's inbox; the next tidying files it. Never a secret: name the vault item.
        </Text>
        <Button size="xs" radius="xl" onClick={submit} loading={capture.isPending} disabled={!text.trim()}>
          Capture
        </Button>
      </Group>
    </Box>
  )
}

interface AttentionItem {
  key: string
  color: string
  icon: ReactNode
  text: ReactNode
  detail?: ReactNode
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

function AttentionFor({ o }: { o: Overview }) {
  const lint = useLint()
  const items: AttentionItem[] = []
  const { status: s, git } = o
  if (o.update.available) items.push({ key: 'update', color: 'accent', icon: <IconArrowUpCircle size={16} />, text: `Version ${o.update.latest} is out: your next session installs it.` })
  if (s.inbox) items.push({ key: 'inbox', color: 'blue', icon: <IconInbox size={16} />, text: `${plural(s.inbox, 'capture')} in the inbox, waiting to be filed` })
  if (s.errors || s.warnings) {
    const counts = [s.errors && plural(s.errors, 'error'), s.warnings && plural(s.warnings, 'warning')].filter(Boolean).join(', ')
    items.push({
      key: 'lint',
      color: s.errors ? 'red' : 'yellow',
      icon: <IconAlertTriangle size={16} />,
      text: `${counts} in the notes`,
      detail: (
        <Stack gap={6}>
          {(lint.data ?? []).map((i, n) => (
            <Text key={n} size="sm">
              <Anchor component={Link} to={noteHref(i.rel)} size="sm" fw={500}>
                {i.rel}
              </Anchor>{' '}
              <Text span size="sm" className="muted">
                {i.message}
              </Text>
            </Text>
          ))}
        </Stack>
      ),
    })
  }
  if (s.due) items.push({ key: 'tidy', color: 'grape', icon: <IconSparkles size={16} />, text: `Tidying due (${s.reasons.join(', ')}): tonight, or at your next session` })
  if (git && !git.remote) items.push({ key: 'remote', color: 'orange', icon: <IconCloudOff size={16} />, text: 'No remote: nothing leaves this machine. Ask a session to set up a private one.' })
  else if (git && git.dirty + git.ahead > 0) items.push({ key: 'unsaved', color: 'gray', icon: <IconCloudUpload size={16} />, text: `${plural(git.dirty, 'unsaved file')}, ${plural(git.ahead, 'commit')} to push: the next sync takes them` })
  if (!items.length) {
    return (
      <Group gap="xs">
        <ThemeIcon size="sm" radius="xl" color="teal" variant="light">
          <IconSparkles size={12} />
        </ThemeIcon>
        <Text size="sm" className="muted">
          All tidy: nothing waiting for you.
        </Text>
      </Group>
    )
  }
  return <Attention items={items} />
}

function Attention({ items }: { items: AttentionItem[] }) {
  const [open, setOpen] = useState<string | null>(null)
  return (
    <Section title="Needs attention">
      <Stack gap={6}>
        {items.map((item) => (
          <Box key={item.key} className="panel" px="md" py={10}>
            <Group gap="sm" wrap="nowrap">
              <UnstyledButton style={{ flex: 1, minWidth: 0, cursor: item.detail ? 'pointer' : 'default' }} onClick={() => item.detail && setOpen(open === item.key ? null : item.key)}>
                <Group gap="sm" wrap="nowrap">
                  <ThemeIcon size={28} radius="md" variant="light" color={item.color}>
                    {item.icon}
                  </ThemeIcon>
                  <Text size="sm" style={{ flex: 1 }}>
                    {item.text}
                  </Text>
                  {item.detail && <IconChevronDown size={16} style={{ transform: open === item.key ? 'rotate(180deg)' : undefined, transition: 'transform 150ms' }} />}
                </Group>
              </UnstyledButton>
            </Group>
            {item.detail && (
              <Collapse expanded={open === item.key}>
                <Box pl={44} pt="sm" pb={4}>
                  {item.detail}
                </Box>
              </Collapse>
            )}
          </Box>
        ))}
      </Stack>
    </Section>
  )
}

function RecentNotes() {
  const notes = useNotes()
  const now = useNow()
  const recent = [...(notes.data ?? [])].sort((a, b) => b.modified - a.modified).slice(0, 7)
  return (
    <Section
      title="Recently changed"
      right={
        <Anchor component={Link} to="/notes" size="xs">
          All notes
        </Anchor>
      }
    >
      {recent.length === 0 ? (
        <Empty>{notes.isLoading ? 'Loading…' : 'No note yet: capture something above, or ask a session to set up your brain.'}</Empty>
      ) : (
        <Box className="panel" p={6}>
          {recent.map((n) => (
            <UnstyledButton key={n.rel} component={Link} to={noteHref(n.rel)} className="row" px="sm" py={10}>
              <Group gap="md" wrap="nowrap" align="flex-start">
                <ThemeIcon size={32} radius="md" variant="light" color={groupColor(groupOf(n.rel))}>
                  <IconFileText size={17} stroke={1.6} />
                </ThemeIcon>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <Group gap={8} wrap="nowrap">
                    <Text size="sm" fw={600} truncate>
                      {n.title}
                    </Text>
                    <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }} ml="auto">
                      {ago(n.modified, now)}
                    </Text>
                  </Group>
                  <Text size="sm" className="muted" lineClamp={1}>
                    {n.summary || n.rel}
                  </Text>
                </div>
              </Group>
            </UnstyledButton>
          ))}
        </Box>
      )}
    </Section>
  )
}

function Report({ report }: { report: { rel: string; text: string } }) {
  const [open, setOpen] = useState(false)
  const date = report.rel.match(/\d{4}-\d{2}-\d{2}/)?.[0]
  return (
    <Section title="Last scheduled tidying">
      <Box className="panel" p="md">
        <Group justify="space-between" mb={open ? 'md' : 0}>
          <Group gap="sm">
            <ThemeIcon size={28} radius="md" variant="light" color="grape">
              <IconSparkles size={16} />
            </ThemeIcon>
            <Text size="sm" fw={600}>
              Report of {date}
            </Text>
          </Group>
          <Button size="compact-xs" variant="subtle" onClick={() => setOpen(!open)}>
            {open ? 'Hide' : 'Read'}
          </Button>
        </Group>
        <Collapse expanded={open}>
          <Markdown text={report.text} />
        </Collapse>
      </Box>
    </Section>
  )
}

function Automations({ jobs }: { jobs: Job[] }) {
  const now = useNow(10_000)
  const run = useRunJob()
  const [logId, setLogId] = useState<string | null>(null)
  return (
    <Section title="Automations">
      <Box className="panel">
        {jobs.length === 0 && (
          <Box px="md">
            <Empty>Every job is off on this machine (schedule in ~/.config/brain/config.json).</Empty>
          </Box>
        )}
        {jobs.map((job, i) => (
          <Group key={job.id} px="md" py="sm" gap="sm" wrap="nowrap" style={{ borderTop: i ? '1px solid var(--app-border)' : undefined }}>
            <JobState job={job} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <Text size="sm" fw={600}>
                {job.title}
              </Text>
              <Text size="xs" className="muted" truncate title={job.summary ?? ''}>
                {job.state === 'running' ? 'Running now…' : job.state === 'queued' ? 'Queued' : job.lastRun ? `${ago(job.lastRun, now)}: ${job.summary}` : 'Never ran'}
              </Text>
              {job.state === 'idle' && (
                <Text size="xs" c="dimmed">
                  Next {ago(job.nextRun, now)} · {job.schedule}
                </Text>
              )}
            </div>
            <Tooltip label="Last log">
              <ActionIcon variant="subtle" color="gray" onClick={() => setLogId(job.id)} aria-label="Last log">
                <IconTerminal2 size={16} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Run now">
              <ActionIcon variant="light" disabled={job.state !== 'idle'} onClick={() => run.mutate(job.id)} aria-label="Run now">
                <IconPlayerPlay size={14} />
              </ActionIcon>
            </Tooltip>
          </Group>
        ))}
      </Box>
      <JobLog id={logId} onClose={() => setLogId(null)} />
    </Section>
  )
}

function JobState({ job }: { job: Job }) {
  if (job.state !== 'idle') return <Loader size={14} />
  const color = job.ok === null ? 'var(--mantine-color-gray-5)' : job.ok ? 'var(--mantine-color-teal-5)' : 'var(--mantine-color-red-5)'
  return <span style={{ width: 9, height: 9, borderRadius: 9, background: color, flexShrink: 0, margin: '0 2px' }} />
}

function JobLog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const log = useJobLog(id)
  return (
    <Drawer opened={id !== null} onClose={onClose} position="right" size="xl" title={<Text fw={600}>Last run: {id}</Text>}>
      <ScrollArea h="calc(100vh - 90px)">
        <Code block style={{ whiteSpace: 'pre-wrap', fontSize: 12.5, lineHeight: 1.6 }}>
          {log.data?.text || 'No run yet.'}
        </Code>
      </ScrollArea>
    </Drawer>
  )
}

/** A commit of the brain, said the way the owner thinks of it. */
function describe(c: Commit): { verb: string; color: string; detail?: string } {
  const s = c.subject
  if (s.startsWith('brain: capture')) return { verb: 'Captured', color: 'blue' }
  if (s.startsWith('brain: save')) return { verb: 'Saved', color: 'gray' }
  if (s.startsWith('brain: sync')) return { verb: 'Updated', color: 'accent', detail: `to ${s.match(/sync (\S+)/)?.[1] ?? 'a new version'}` }
  if (s.startsWith('brain: tidying on')) return { verb: 'Tidying started', color: 'grape', detail: `on ${s.slice('brain: tidying on '.length)}` }
  if (s.startsWith('garden:')) return { verb: 'Tidied', color: 'grape', detail: s.slice('garden:'.length).trim() }
  return { verb: s, color: 'gray' }
}

const isNote = (f: string) => f.endsWith('.md') && !f.startsWith('.') && !['_index.md', 'AGENTS.md', 'CLAUDE.md', 'GEMINI.md'].includes(f)

function Activity() {
  const activity = useActivity()
  const now = useNow()
  const commits = (activity.data ?? []).slice(0, 12)
  return (
    <Section title="Activity">
      {commits.length === 0 ? (
        <Empty>{activity.isLoading ? 'Loading…' : 'No history yet.'}</Empty>
      ) : (
        <Stack gap={0}>
          {commits.map((c, i) => {
            const d = describe(c)
            const notes = c.files.filter(isNote)
            return (
              <Group key={c.id} gap="sm" wrap="nowrap" align="flex-start">
                <Stack gap={0} align="center" pt={6} style={{ alignSelf: 'stretch' }}>
                  <span style={{ width: 8, height: 8, borderRadius: 8, background: `var(--mantine-color-${d.color}-5)`, flexShrink: 0 }} />
                  {i < commits.length - 1 && <span style={{ flex: 1, width: 1, background: 'var(--app-border)', marginTop: 4 }} />}
                </Stack>
                <Box pb="md" style={{ flex: 1, minWidth: 0 }}>
                  <Group gap={6} wrap="nowrap">
                    <Text size="sm" fw={550} truncate>
                      {d.verb}
                      {d.detail && (
                        <Text span size="sm" className="muted" fw={400}>
                          {' '}
                          {d.detail}
                        </Text>
                      )}
                    </Text>
                    <Text size="xs" c="dimmed" ml="auto" style={{ whiteSpace: 'nowrap' }}>
                      {ago(c.at, now)}
                    </Text>
                  </Group>
                  {notes.length > 0 && (
                    <Group gap={4} mt={6}>
                      {notes.slice(0, 4).map((f) => (
                        <Badge key={f} component={Link} to={noteHref(f)} variant="default" size="sm" radius="sm" tt="none" fw={450} style={{ cursor: 'pointer' }}>
                          {f.replace(/\/README\.md$/, '').replace(/\.md$/, '').split('/').at(-1)}
                        </Badge>
                      ))}
                      {notes.length > 4 && (
                        <Text size="xs" c="dimmed">
                          +{notes.length - 4}
                        </Text>
                      )}
                    </Group>
                  )}
                </Box>
              </Group>
            )
          })}
        </Stack>
      )}
    </Section>
  )
}

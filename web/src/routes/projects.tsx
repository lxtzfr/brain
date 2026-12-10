import { ActionIcon, Anchor, Badge, Box, Button, CopyButton, Grid, Group, Menu, SimpleGrid, Stack, Text, TextInput, Tooltip } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import {
  IconBrandGithub,
  IconBrandGitlab,
  IconCheck,
  IconCopy,
  IconDotsVertical,
  IconExternalLink,
  IconFilePlus,
  IconFolderPlus,
  IconGitBranch,
  IconSearch,
  IconSparkles,
} from '@tabler/icons-react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { ago, noteHref, useNow, useProjects, type Project, type Repo } from '../api'
import { Empty, Page } from '../components/Page'

export const Route = createFileRoute('/projects')({ component: ProjectsPage })

const STATUS: Record<string, { color: string; order: number }> = {
  active: { color: 'teal', order: 0 },
  paused: { color: 'yellow', order: 1 },
  idea: { color: 'blue', order: 2 },
  done: { color: 'gray', order: 3 },
  archived: { color: 'gray', order: 4 },
}
const DEFAULT_BRANCHES = new Set(['main', 'master', 'develop', 'dev', 'trunk'])

const segments = (path: string) => path.split(/[\\/]+/).filter(Boolean)
const repoName = (r: Repo) => (r.path ? segments(r.path).at(-1) : r.origin?.replace(/\.git$/, '').split(/[/:]/).at(-1)) ?? '?'
const remote = (r: Repo) => r.origin ?? r.path ?? ''

// Prompts the owner pastes into a session in their brain: the notes are theirs, the viewer never writes them.
const prompts = {
  newNote: (r: Repo) =>
    `Create the project note for the clone ${r.path}${r.origin ? ` (${r.origin})` : ''}: read its README, ask me what is missing, and list it in \`repos:\` of the note's frontmatter.`,
  addTo: (r: Repo, p: Project) => `Add ${remote(r)} to \`repos:\` in the frontmatter of ${p.note} (its clone: ${r.path}).`,
  sortAll: (repos: Repo[]) =>
    `These clones have no project note:\n${repos.map((r) => `- ${r.path}${r.origin ? ` (${r.origin})` : ''}`).join('\n')}\nAsk me which belong to an existing project (add them to its \`repos:\`), which need a note of their own (create it), and which to leave out.`,
}

function copyPrompt(text: string) {
  navigator.clipboard.writeText(text).then(
    () => notifications.show({ color: 'teal', title: 'Prompt copied', message: 'Paste it in a session in your brain.' }),
    () => notifications.show({ color: 'red', title: 'Copy failed', message: text }),
  )
}

const matches = (q: string, ...texts: (string | null | undefined)[]) => !q || texts.some((t) => t?.toLowerCase().includes(q))

/** Every clone on this machine, under the project note that names it; the clones no note claims last, to be sorted. */
function ProjectsPage() {
  const data = useProjects()
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const repoMatches = (r: Repo) => matches(q, r.path, r.origin, r.branch)
  const all = [...(data.data?.projects ?? [])].sort(
    (a, b) => (STATUS[a.status ?? '']?.order ?? 9) - (STATUS[b.status ?? '']?.order ?? 9) || a.title.localeCompare(b.title),
  )
  const projects = all
    .map((p) => (matches(q, p.title, p.slug, p.summary) ? p : { ...p, repos: p.repos.filter(repoMatches) }))
    .filter((p) => !q || matches(q, p.title, p.slug, p.summary) || p.repos.length)
  const others = (data.data?.others ?? []).filter(repoMatches)
  const clones = all.reduce((n, p) => n + p.repos.filter((r) => r.path).length, 0) + (data.data?.others.length ?? 0)
  return (
    <Page
      title="Projects"
      subtitle={data.data ? `${all.length} projects · ${clones} clones on this machine · ${data.data.others.length} in no project` : undefined}
      actions={
        <TextInput
          placeholder="Filter projects and repos"
          leftSection={<IconSearch size={15} />}
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
          radius="xl"
          w={{ base: '100%', xs: 260 }}
        />
      }
    >
      {!data.data ? (
        <Empty>{data.isLoading ? 'Loading…' : 'The daemon did not answer.'}</Empty>
      ) : (
        <Stack gap={28}>
          {all.length === 0 && <Empty>No project note yet: ask a session to set up your brain (it lists your clones and asks which to keep).</Empty>}
          {projects.map((p) => (
            <ProjectGroup key={p.note} p={p} />
          ))}
          {others.length > 0 && <OthersGroup repos={others} projects={all} />}
          {q && !projects.length && !others.length && <Empty>Nothing matches “{query}”.</Empty>}
        </Stack>
      )}
    </Page>
  )
}

function GroupHeader({ title, badge, summary, right }: { title: ReactNode; badge?: ReactNode; summary?: string; right?: ReactNode }) {
  return (
    <Group justify="space-between" align="flex-end" mb="sm" gap="sm">
      <Box miw={0}>
        <Group gap="sm" wrap="nowrap">
          {title}
          {badge}
        </Group>
        {summary && (
          <Text size="sm" className="muted" truncate mt={2}>
            {summary}
          </Text>
        )}
      </Box>
      {right}
    </Group>
  )
}

// One row per project, who it is beside its repos: a project with one repo takes one line.
function ProjectGroup({ p }: { p: Project }) {
  const color = STATUS[p.status ?? '']?.color
  return (
    <Grid gap="sm">
      <Grid.Col span={{ base: 12, md: 4 }}>
        <Box pl={12} py={4} style={{ borderLeft: `3px solid var(--mantine-color-${color ?? 'gray'}-${color ? 5 : 4})` }}>
          <Group gap="xs" wrap="nowrap">
            <Anchor component={Link} to={noteHref(p.note)} fw={650} fz="lg" c="inherit" underline="hover" truncate>
              {p.title}
            </Anchor>
            <Badge variant={color ? 'light' : 'outline'} color={color ?? 'gray'} radius="sm" size="sm" style={{ flexShrink: 0 }}>
              {p.status ?? 'no status'}
            </Badge>
          </Group>
          <Text size="sm" className="muted" lineClamp={2} mt={2} title={p.summary}>
            {p.summary || 'No summary yet.'}
          </Text>
        </Box>
      </Grid.Col>
      <Grid.Col span={{ base: 12, md: 8 }}>
        {p.repos.length ? (
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
            {p.repos.map((r) => (
              <RepoCard key={r.path ?? r.origin} r={r} />
            ))}
          </SimpleGrid>
        ) : (
          <Text size="sm" c="dimmed" pt={6}>
            No repo found: list its remotes in <code>repos:</code> of its note.
          </Text>
        )}
      </Grid.Col>
    </Grid>
  )
}

function OthersGroup({ repos, projects }: { repos: Repo[]; projects: Project[] }) {
  return (
    <section>
      <GroupHeader
        title={
          <Text fw={650} fz="lg">
            Other repos
          </Text>
        }
        badge={
          <Badge variant="light" color="gray" radius="sm">
            {repos.length}
          </Badge>
        }
        summary="Clones in no project note, most recently used first."
        right={
          <Button size="xs" variant="light" radius="xl" leftSection={<IconSparkles size={14} />} onClick={() => copyPrompt(prompts.sortAll(repos))}>
            Copy a prompt to sort them
          </Button>
        }
      />
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="sm">
        {repos.map((r) => (
          <RepoCard key={r.path} r={r} actions={<StartNote r={r} projects={projects} />} />
        ))}
      </SimpleGrid>
    </section>
  )
}

function ForgeIcon({ url }: { url: string }) {
  if (url.includes('github.')) return <IconBrandGithub size={15} />
  if (url.includes('gitlab.')) return <IconBrandGitlab size={15} />
  return <IconExternalLink size={15} />
}

function RepoCard({ r, actions }: { r: Repo; actions?: ReactNode }) {
  const now = useNow(60_000)
  const parent = r.path ? segments(r.path).at(-2) : null
  const branch = r.branch && (
    <Tooltip label="Current branch">
      <Badge
        variant={DEFAULT_BRANCHES.has(r.branch) ? 'default' : 'light'}
        color={DEFAULT_BRANCHES.has(r.branch) ? 'gray' : 'violet'}
        radius="sm"
        leftSection={<IconGitBranch size={12} />}
        tt="none"
        maw={150}
        style={{ flexShrink: 1, minWidth: 0 }}
      >
        {r.branch}
      </Badge>
    </Tooltip>
  )
  return (
    <Box className="panel" px="md" py={10} style={r.path ? undefined : { borderStyle: 'dashed', boxShadow: 'none' }}>
      <Group justify="space-between" wrap="nowrap" gap="xs">
        <Text fw={600} truncate title={r.path ?? r.origin ?? ''}>
          {parent && (
            <Text span c="dimmed" fw={400}>
              {parent}/
            </Text>
          )}
          {repoName(r)}
        </Text>
        <Group gap={2} wrap="nowrap" style={{ flexShrink: 0 }}>
          {r.web && (
            <Tooltip label={r.web.replace(/^https:\/\//, '')}>
              <ActionIcon component="a" href={r.web} target="_blank" size="sm" variant="subtle" color="gray" aria-label="Open on its forge">
                <ForgeIcon url={r.web} />
              </ActionIcon>
            </Tooltip>
          )}
          {actions}
        </Group>
      </Group>
      {r.path ? (
        <Group gap={4} wrap="nowrap" mt={4}>
          <Text size="xs" ff="monospace" className="muted" truncate style={{ flex: 1 }} title={r.path}>
            {r.path}
          </Text>
          <CopyText value={r.path} label="Copy the path" />
        </Group>
      ) : (
        <Group gap={4} wrap="nowrap" mt={4}>
          <Text size="xs" c="dimmed" truncate style={{ flex: 1 }}>
            Not cloned on this machine
          </Text>
          {r.origin && <CopyText value={`git clone ${r.origin}`} label="Copy the clone command" />}
        </Group>
      )}
      {(branch || r.active) && (
        <Group justify="space-between" wrap="nowrap" mt={6} gap="xs">
          {branch ?? <span />}
          {r.active && (
            <Text size="xs" c="dimmed" style={{ flexShrink: 0 }} title={new Date(r.active).toLocaleString()}>
              {ago(Date.parse(r.active), now)}
            </Text>
          )}
        </Group>
      )}
    </Box>
  )
}

function CopyText({ value, label }: { value: string; label: string }) {
  return (
    <CopyButton value={value}>
      {({ copied, copy }) => (
        <Tooltip label={copied ? 'Copied' : label}>
          <ActionIcon size="sm" variant="subtle" color="gray" onClick={copy} aria-label={label}>
            {copied ? <IconCheck size={13} /> : <IconCopy size={13} />}
          </ActionIcon>
        </Tooltip>
      )}
    </CopyButton>
  )
}

/** Start a note for a clone, or file it under a project: each copies the prompt for a brain session. */
function StartNote({ r, projects }: { r: Repo; projects: Project[] }) {
  return (
    <Menu position="bottom-end" withinPortal shadow="md" width={260}>
      <Menu.Target>
        <Tooltip label="Give it a note">
          <ActionIcon size="sm" variant="subtle" color="gray" aria-label="Give it a note">
            <IconDotsVertical size={15} />
          </ActionIcon>
        </Tooltip>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>Copies a prompt for your brain</Menu.Label>
        <Menu.Item leftSection={<IconFilePlus size={15} />} onClick={() => copyPrompt(prompts.newNote(r))}>
          Start its project note
        </Menu.Item>
        {projects.length > 0 && <Menu.Label>Add it to a project</Menu.Label>}
        <Box mah={260} style={{ overflowY: 'auto' }}>
          {projects.map((p) => (
            <Menu.Item key={p.note} leftSection={<IconFolderPlus size={15} />} onClick={() => copyPrompt(prompts.addTo(r, p))}>
              {p.title}
            </Menu.Item>
          ))}
        </Box>
      </Menu.Dropdown>
    </Menu>
  )
}

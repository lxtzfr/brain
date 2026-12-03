import { ActionIcon, Anchor, Badge, Box, CopyButton, Group, SimpleGrid, Stack, Text, Tooltip } from '@mantine/core'
import { IconBrandGithub, IconCheck, IconCopy, IconFolder, IconFolderOff, IconGitBranch } from '@tabler/icons-react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { noteHref, useProjects, type Project } from '../api'
import { Empty, Page } from '../components/Page'

export const Route = createFileRoute('/projects')({ component: ProjectsPage })

const STATUS: Record<string, { color: string; order: number }> = {
  active: { color: 'teal', order: 0 },
  paused: { color: 'yellow', order: 1 },
  idea: { color: 'blue', order: 2 },
  done: { color: 'gray', order: 3 },
  archived: { color: 'gray', order: 4 },
}

/** A web URL for a clone URL, when its host is a known forge. */
function webUrl(repo: string | null): string | null {
  if (!repo) return null
  const m = repo.match(/^(?:https?:\/\/|ssh:\/\/)?(?:[^@/]+@)?([^/:]+)[:/](.+?)(?:\.git)?\/?$/)
  return m ? `https://${m[1]}/${m[2]}` : null
}

function ProjectsPage() {
  const projects = useProjects()
  const list = [...(projects.data ?? [])].sort((a, b) => (STATUS[a.status ?? '']?.order ?? 9) - (STATUS[b.status ?? '']?.order ?? 9) || a.title.localeCompare(b.title))
  const active = list.filter((p) => p.status === 'active').length
  return (
    <Page title="Projects" subtitle={projects.data ? `${list.length} projects · ${active} active` : undefined}>
      {list.length === 0 ? (
        <Empty>{projects.isLoading ? 'Loading…' : 'No project note yet: ask a session to set up your brain (it lists your clones and asks which to keep).'}</Empty>
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
          {list.map((p) => (
            <ProjectCard key={p.note} p={p} />
          ))}
        </SimpleGrid>
      )}
    </Page>
  )
}

function ProjectCard({ p }: { p: Project }) {
  const url = webUrl(p.repo)
  const color = STATUS[p.status ?? '']?.color ?? 'gray'
  return (
    <Box className="panel" p="lg" style={{ display: 'flex', flexDirection: 'column', borderTop: `3px solid var(--mantine-color-${color}-5)` }}>
      <Group justify="space-between" wrap="nowrap" mb={6}>
        <Anchor component={Link} to={noteHref(p.note)} fw={650} fz="lg" c="inherit" underline="hover" truncate>
          {p.title}
        </Anchor>
        <Badge variant="light" color={color} radius="sm">
          {p.status ?? 'no status'}
        </Badge>
      </Group>
      <Text size="sm" className="muted" lineClamp={3} style={{ flex: 1 }}>
        {p.summary || 'No summary yet.'}
      </Text>
      <Stack gap={6} mt="md" pt="sm" style={{ borderTop: '1px solid var(--app-border)' }}>
        <Group gap={8} wrap="nowrap">
          {p.path ? <IconFolder size={15} color="var(--mantine-color-teal-5)" /> : <IconFolderOff size={15} color="var(--app-faint)" />}
          <Text size="xs" ff={p.path ? 'monospace' : undefined} c={p.path ? undefined : 'dimmed'} truncate style={{ flex: 1 }} title={p.path ?? ''}>
            {p.path ?? 'not cloned on this machine'}
          </Text>
          {p.path && (
            <CopyButton value={p.path}>
              {({ copied, copy }) => (
                <Tooltip label={copied ? 'Copied' : 'Copy the path'}>
                  <ActionIcon size="sm" variant="subtle" color="gray" onClick={copy} aria-label="Copy the path">
                    {copied ? <IconCheck size={13} /> : <IconCopy size={13} />}
                  </ActionIcon>
                </Tooltip>
              )}
            </CopyButton>
          )}
        </Group>
        {p.repo && (
          <Group gap={8} wrap="nowrap">
            {url?.includes('github.com') ? <IconBrandGithub size={15} /> : <IconGitBranch size={15} />}
            {url ? (
              <Anchor href={url} target="_blank" size="xs" truncate>
                {url.replace(/^https:\/\//, '')}
              </Anchor>
            ) : (
              <Text size="xs" truncate>
                {p.repo}
              </Text>
            )}
          </Group>
        )}
      </Stack>
    </Box>
  )
}

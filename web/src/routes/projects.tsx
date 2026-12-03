import { Anchor, Badge, Card, Code, Stack, Table, Text, Title } from '@mantine/core'
import { Link, createFileRoute } from '@tanstack/react-router'
import { noteHref, useProjects } from '../api'

export const Route = createFileRoute('/projects')({ component: ProjectsPage })

const STATUS_COLORS: Record<string, string> = { active: 'green', paused: 'yellow', idea: 'blue', done: 'gray', archived: 'gray' }

function ProjectsPage() {
  const projects = useProjects()
  const list = projects.data ?? []
  return (
    <Stack gap="md">
      <Title order={3}>Projects</Title>
      <Card withBorder>
        {list.length === 0 ? (
          <Text c="dimmed">
            {projects.isLoading ? 'Loading…' : 'No project note yet: ask a session to set up the brain (brain-setup).'}
          </Text>
        ) : (
          <Table.ScrollContainer minWidth={640}>
            <Table verticalSpacing="sm">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Project</Table.Th>
                  <Table.Th>Status</Table.Th>
                  <Table.Th>Clone on this machine</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {list.map((p) => (
                  <Table.Tr key={p.note}>
                    <Table.Td>
                      <Anchor component={Link} to={noteHref(p.note)} fw={500}>
                        {p.title}
                      </Anchor>
                      <Text size="xs" c="dimmed" lineClamp={2}>
                        {p.summary}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Badge variant="light" color={STATUS_COLORS[p.status ?? ''] ?? 'gray'}>
                        {p.status ?? '?'}
                      </Badge>
                    </Table.Td>
                    <Table.Td>
                      {p.path ? <Code>{p.path}</Code> : <Text size="sm" c="dimmed">not cloned here</Text>}
                      {p.repo && (
                        <Text size="xs" c="dimmed">
                          {p.repo}
                        </Text>
                      )}
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Card>
    </Stack>
  )
}

import { Badge, Button, Card, Code, Group, Stack, Table, Text, Title } from '@mantine/core'
import { createFileRoute } from '@tanstack/react-router'
import { useCheckSources, useSources, type SourceCheck } from '../api'

export const Route = createFileRoute('/sources')({ component: SourcesPage })

const STATE: Record<SourceCheck['state'], { color: string; label: string }> = {
  ok: { color: 'green', label: 'ok' },
  login: { color: 'orange', label: 'login needed' },
  missing: { color: 'red', label: 'CLI missing' },
  unchecked: { color: 'gray', label: 'no check' },
}

/** The tools in sources.md: live data stays in its app, read with its CLI. */
function SourcesPage() {
  const sources = useSources()
  const check = useCheckSources()
  const results = new Map((check.data ?? []).map((r) => [r.name, r]))
  const list = sources.data ?? []
  return (
    <Stack gap="md">
      <Group justify="space-between">
        <Title order={3}>Sources</Title>
        <Button variant="light" loading={check.isPending} onClick={() => check.mutate()} disabled={list.length === 0}>
          Check access
        </Button>
      </Group>
      <Card withBorder>
        {list.length === 0 ? (
          <Text c="dimmed">{sources.isLoading ? 'Loading…' : 'No tool in sources.md yet: ask a session to connect one (brain-connect).'}</Text>
        ) : (
          <Table.ScrollContainer minWidth={600}>
            <Table verticalSpacing="sm">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Tool</Table.Th>
                  <Table.Th>CLI</Table.Th>
                  <Table.Th>Read commands</Table.Th>
                  <Table.Th>Access</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {list.map((s) => {
                  const r = results.get(s.name)
                  return (
                    <Table.Tr key={s.name}>
                      <Table.Td fw={500}>{s.name}</Table.Td>
                      <Table.Td>{s.fields.cli ? <Code>{s.fields.cli}</Code> : '-'}</Table.Td>
                      <Table.Td>
                        <Text size="sm" lineClamp={2}>
                          {s.fields.read ?? ''}
                        </Text>
                        {s.fields.account && (
                          <Text size="xs" c="dimmed">
                            account: {s.fields.account}
                          </Text>
                        )}
                      </Table.Td>
                      <Table.Td>
                        {r ? (
                          <Badge color={STATE[r.state].color} variant="light" title={r.detail}>
                            {STATE[r.state].label}
                          </Badge>
                        ) : (
                          <Text size="sm" c="dimmed">
                            not checked
                          </Text>
                        )}
                      </Table.Td>
                    </Table.Tr>
                  )
                })}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Card>
    </Stack>
  )
}

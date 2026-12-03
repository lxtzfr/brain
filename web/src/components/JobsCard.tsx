import { ActionIcon, Badge, Card, Code, Drawer, Group, Loader, ScrollArea, Table, Text, Title, Tooltip } from '@mantine/core'
import { IconFileText, IconPlayerPlay } from '@tabler/icons-react'
import { useState } from 'react'
import { ago, useJobLog, useNow, useRunJob, type Job } from '../api'

/** The daemon's scheduled jobs: when they ran, how it went, when they run next; run one now, read its last log. */
export function JobsCard({ jobs }: { jobs: Job[] }) {
  const now = useNow()
  const run = useRunJob()
  const [logId, setLogId] = useState<string | null>(null)
  return (
    <Card withBorder>
      <Title order={5} mb="xs">
        Scheduled jobs
      </Title>
      {jobs.length === 0 ? (
        <Text c="dimmed" size="sm">
          No job: every one is turned off in this machine's <Code>schedule</Code> (~/.config/brain/config.json).
        </Text>
      ) : (
        <Table.ScrollContainer minWidth={560}>
          <Table verticalSpacing="xs">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Job</Table.Th>
                <Table.Th>Last run</Table.Th>
                <Table.Th>Next</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {jobs.map((job) => (
                <Table.Tr key={job.id}>
                  <Table.Td>
                    <Text size="sm" fw={500}>
                      {job.title}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {job.schedule}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <JobResult job={job} now={now} />
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{job.state === 'idle' ? ago(job.nextRun, now) : ''}</Text>
                  </Table.Td>
                  <Table.Td>
                    <Group gap={4} justify="flex-end" wrap="nowrap">
                      <Tooltip label="Run now">
                        <ActionIcon variant="subtle" disabled={job.state !== 'idle'} onClick={() => run.mutate(job.id)}>
                          <IconPlayerPlay size={16} />
                        </ActionIcon>
                      </Tooltip>
                      <Tooltip label="Last log">
                        <ActionIcon variant="subtle" onClick={() => setLogId(job.id)}>
                          <IconFileText size={16} />
                        </ActionIcon>
                      </Tooltip>
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      <JobLog id={logId} onClose={() => setLogId(null)} />
    </Card>
  )
}

function JobResult({ job, now }: { job: Job; now: number }) {
  if (job.state !== 'idle') {
    return (
      <Group gap="xs">
        <Loader size="xs" />
        <Text size="sm">{job.state}</Text>
      </Group>
    )
  }
  if (!job.lastRun) return <Text size="sm" c="dimmed">never</Text>
  return (
    <Group gap="xs" wrap="nowrap">
      <Badge size="sm" color={job.ok ? 'green' : 'red'} variant="light">
        {job.ok ? 'ok' : 'failed'}
      </Badge>
      <Text size="sm" lineClamp={1} title={job.summary ?? ''}>
        {ago(job.lastRun, now)}: {job.summary}
      </Text>
    </Group>
  )
}

function JobLog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const log = useJobLog(id)
  return (
    <Drawer opened={id !== null} onClose={onClose} position="right" size="xl" title={`Last run of ${id}`}>
      <ScrollArea h="calc(100vh - 100px)">
        <Code block style={{ whiteSpace: 'pre-wrap' }}>
          {log.data?.text || 'No run yet.'}
        </Code>
      </ScrollArea>
    </Drawer>
  )
}

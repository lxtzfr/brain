import { Badge, Box, Button, Code, Group, SimpleGrid, Stack, Text, ThemeIcon } from '@mantine/core'
import { IconCheck, IconKey, IconPlugConnected, IconQuestionMark, IconTerminal2, IconX } from '@tabler/icons-react'
import { createFileRoute } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useCheckSources, useSources, type Source, type SourceCheck } from '../api'
import { Empty, Page } from '../components/Page'

export const Route = createFileRoute('/sources')({ component: SourcesPage })

const STATE: Record<SourceCheck['state'], { color: string; label: string; icon: ReactNode }> = {
  ok: { color: 'teal', label: 'Connected', icon: <IconCheck size={14} /> },
  login: { color: 'orange', label: 'Log in needed', icon: <IconKey size={14} /> },
  missing: { color: 'red', label: 'CLI not installed', icon: <IconX size={14} /> },
  unchecked: { color: 'gray', label: 'No check command', icon: <IconQuestionMark size={14} /> },
}

/** The tools in sources.md: live data stays in its app, read with its own CLI. */
function SourcesPage() {
  const sources = useSources()
  const check = useCheckSources()
  const results = new Map((check.data ?? []).map((r) => [r.name, r]))
  const list = sources.data ?? []
  return (
    <Page
      title="Sources"
      subtitle="Where live data stays: each tool is read with its own CLI, never copied into notes."
      actions={
        list.length > 0 && (
          <Button variant="light" radius="xl" leftSection={<IconPlugConnected size={16} />} loading={check.isPending} onClick={() => check.mutate()}>
            Check access
          </Button>
        )
      }
    >
      {list.length === 0 ? (
        <Empty>{sources.isLoading ? 'Loading…' : 'No tool connected yet: ask a session to connect one (gh, wrangler, bw…).'}</Empty>
      ) : (
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
          {list.map((s) => (
            <SourceCard key={s.name} s={s} result={results.get(s.name)} />
          ))}
        </SimpleGrid>
      )}
    </Page>
  )
}

const commands = (text?: string) => (text ? text.split(/,\s*(?=[a-z])/i).map((c) => c.trim()).filter(Boolean) : [])

function SourceCard({ s, result }: { s: Source; result?: SourceCheck }) {
  const state = result ? STATE[result.state] : null
  const reads = commands(s.fields.read)
  const writes = commands(s.fields['write (ask first)'] ?? s.fields.write)
  return (
    <Box className="panel" p="lg">
      <Group justify="space-between" wrap="nowrap" mb="sm">
        <Group gap="sm" wrap="nowrap">
          <ThemeIcon size={34} radius="md" variant="light">
            <IconTerminal2 size={18} />
          </ThemeIcon>
          <div>
            <Text fw={650}>{s.name}</Text>
            {s.fields.account && (
              <Text size="xs" c="dimmed">
                {s.fields.account}
              </Text>
            )}
          </div>
        </Group>
        {state ? (
          <Badge color={state.color} variant="light" leftSection={state.icon} radius="sm" title={result?.detail}>
            {state.label}
          </Badge>
        ) : (
          s.fields.cli && <Code>{s.fields.cli}</Code>
        )}
      </Group>
      <Stack gap={8}>
        {reads.length > 0 && <Commands label="Reads freely" items={reads} />}
        {writes.length > 0 && <Commands label="Asks before" items={writes} />}
        {s.fields.secret && (
          <Text size="xs" c="dimmed">
            Token in the vault: {s.fields.secret}
          </Text>
        )}
      </Stack>
    </Box>
  )
}

function Commands({ label, items }: { label: string; items: string[] }) {
  return (
    <div>
      <Text className="eyebrow" mb={4}>
        {label}
      </Text>
      <Group gap={4}>
        {items.map((c) => (
          <Code key={c} fz={11.5}>
            {c}
          </Code>
        ))}
      </Group>
    </div>
  )
}

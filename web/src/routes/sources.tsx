import { Badge, Box, Button, Code, Collapse, Group, Loader, SimpleGrid, Stack, Text, Tooltip, UnstyledButton } from '@mantine/core'
import { IconCheck, IconChevronDown, IconKey, IconQuestionMark, IconRefresh, IconX } from '@tabler/icons-react'
import { createFileRoute } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { useSourceAccess, useSources, type Source, type SourceCheck } from '../api'
import { Empty, Page } from '../components/Page'

export const Route = createFileRoute('/sources')({ component: SourcesPage })

type State = SourceCheck['state']
const STATE: Record<State, { color: string; label: string; icon: ReactNode; order: number }> = {
  login: { color: 'orange', label: 'Log in needed', icon: <IconKey size={13} />, order: 0 },
  missing: { color: 'red', label: 'CLI missing', icon: <IconX size={13} />, order: 1 },
  unchecked: { color: 'gray', label: 'No check', icon: <IconQuestionMark size={13} />, order: 2 },
  ok: { color: 'teal', label: 'Connected', icon: <IconCheck size={13} />, order: 3 },
}

/** The tools in sources.md, each with its access checked when the page opens: what needs the owner comes first. */
function SourcesPage() {
  const sources = useSources()
  const access = useSourceAccess()
  const results = new Map((access.data ?? []).map((r) => [r.name, r]))
  const order = (s: Source) => STATE[results.get(s.name)?.state ?? 'ok'].order
  const list = [...(sources.data ?? [])].sort((a, b) => order(a) - order(b))
  const counts = (access.data ?? []).reduce<Partial<Record<State, number>>>((acc, r) => ({ ...acc, [r.state]: (acc[r.state] ?? 0) + 1 }), {})
  return (
    <Page
      title="Sources"
      subtitle={
        access.data ? (
          <Group gap="xs" component="span">
            {(Object.keys(STATE) as State[])
              .filter((s) => counts[s])
              .sort((a, b) => STATE[b].order - STATE[a].order)
              .map((s) => (
                <Badge key={s} component="span" color={STATE[s].color} variant="light" radius="sm" leftSection={STATE[s].icon}>
                  {counts[s]} {STATE[s].label.toLowerCase()}
                </Badge>
              ))}
          </Group>
        ) : (
          'Live data stays in its app, read with its own CLI, never copied into notes.'
        )
      }
      actions={
        list.length > 0 && (
          <Button variant="subtle" color="gray" radius="xl" size="sm" leftSection={<IconRefresh size={15} />} loading={access.isFetching} onClick={() => access.refetch()}>
            Check again
          </Button>
        )
      }
    >
      {list.length === 0 ? (
        <Empty>{sources.isLoading ? 'Loading…' : 'No tool connected yet: ask a session to connect one (gh, cf, bw…).'}</Empty>
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="sm" style={{ alignItems: 'start' }}>
          {list.map((s) => (
            <SourceCard key={s.name} s={s} result={results.get(s.name)} checking={access.isFetching} />
          ))}
        </SimpleGrid>
      )}
    </Page>
  )
}

const commands = (text?: string) => (text ? text.split(/,\s*(?=[a-z])/i).map((c) => c.trim()).filter(Boolean) : [])
const SHOWN = new Set(['cli', 'check', 'read', 'write', 'write (ask first)', 'account'])

function SourceCard({ s, result, checking }: { s: Source; result?: SourceCheck; checking: boolean }) {
  const [open, setOpen] = useState(false)
  const state = result ? STATE[result.state] : null
  const cli = s.fields.cli?.split(/[\s,(]/)[0]
  const reads = commands(s.fields.read)
  const writes = commands(s.fields['write (ask first)'] ?? s.fields.write)
  const extra = Object.entries(s.fields).filter(([key]) => !SHOWN.has(key))
  const cliNote = s.fields.cli && s.fields.cli !== cli ? s.fields.cli.slice(cli?.length ?? 0).replace(/^[\s(]+|\)$/g, '') : ''
  return (
    <Box className="panel" style={{ borderLeft: `3px solid var(--mantine-color-${state?.color ?? 'gray'}-5)`, overflow: 'hidden' }}>
      <UnstyledButton onClick={() => setOpen((o) => !o)} w="100%" px="md" py="sm" aria-expanded={open}>
        <Group justify="space-between" wrap="nowrap" gap="xs">
          <Text fw={650} truncate>
            {s.name}
          </Text>
          {state ? (
            <Tooltip label={result?.detail} disabled={!result?.detail} multiline w={320}>
              <Badge color={state.color} variant="light" leftSection={state.icon} radius="sm" style={{ flexShrink: 0 }}>
                {state.label}
              </Badge>
            </Tooltip>
          ) : (
            checking && <Loader size={14} />
          )}
        </Group>
        <Text size="xs" className="muted" truncate mt={2} title={s.fields.account}>
          {s.fields.account ?? 'No account noted'}
        </Text>
        <Group justify="space-between" wrap="nowrap" mt={8}>
          {cli ? <Code fz={11.5}>{cli}</Code> : <Text size="xs" c="dimmed">no CLI</Text>}
          <Group gap={4} wrap="nowrap" c="dimmed">
            <Text size="xs">{reads.length + writes.length} commands</Text>
            <IconChevronDown size={14} style={{ transform: open ? 'rotate(180deg)' : undefined, transition: 'transform 150ms' }} />
          </Group>
        </Group>
        {result?.state === 'login' && result.detail && (
          <Text size="xs" c="orange" truncate mt={6} title={result.detail}>
            {result.detail}
          </Text>
        )}
      </UnstyledButton>
      <Collapse expanded={open}>
        <Stack gap={10} px="md" pb="md" pt={4} style={{ borderTop: '1px solid var(--app-border)' }}>
          {s.fields.account && <Detail label="Account">{s.fields.account}</Detail>}
          {cliNote && <Detail label="CLI">{cliNote}</Detail>}
          {s.fields.check && <Commands label="Checks access with" items={[s.fields.check]} />}
          {reads.length > 0 && <Commands label="Reads freely" items={reads} />}
          {writes.length > 0 && <Commands label="Asks before" items={writes} />}
          {extra.map(([key, value]) => (
            <Detail key={key} label={key}>
              {value}
            </Detail>
          ))}
        </Stack>
      </Collapse>
    </Box>
  )
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <Text className="eyebrow" mb={2}>
        {label}
      </Text>
      <Text size="xs" style={{ overflowWrap: 'anywhere' }}>
        {children}
      </Text>
    </div>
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
          <Code key={c} fz={11} style={{ overflowWrap: 'anywhere', whiteSpace: 'normal' }}>
            {c}
          </Code>
        ))}
      </Group>
    </div>
  )
}

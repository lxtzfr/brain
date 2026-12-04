import { ActionIcon, Anchor, Box, CopyButton, Group, Loader, Switch, Text, Tooltip } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { IconCheck, IconCopy, IconExternalLink, IconRefresh } from '@tabler/icons-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ago, call, useNow } from '../api'
import { Section } from './Page'

// Claude Code's Remote Control, kept running by the daemon (lib/remote.mjs, GET / POST /api/remote). Its updates are
// pushed on the event stream (`remote`, in useEvents).
export interface RemoteState {
  enabled: boolean
  status: 'off' | 'running' | 'restarting' | 'failed'
  pid: number | null
  url: string | null
  since: number | null
  lastError: string | null
  fix: string | null
  restarts: number
  retryAt: number | null
  log: string
}

export const useRemote = () => useQuery({ queryKey: ['remote'], queryFn: () => call<RemoteState | null>('/api/remote') })

function useSetRemote() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: { enabled?: boolean; restart?: boolean }) => call<RemoteState>('/api/remote', body),
    onSuccess: (state) => client.setQueryData(['remote'], state),
    onError: (error: Error) => notifications.show({ color: 'red', title: 'Remote Control', message: error.message }),
  })
}

const DOT: Record<RemoteState['status'], string> = {
  off: 'var(--mantine-color-gray-5)',
  running: 'var(--mantine-color-teal-5)',
  restarting: 'var(--mantine-color-yellow-5)',
  failed: 'var(--mantine-color-red-5)',
}

/** Remote Control on the home page: its state, a switch that turns it on or off (the machine config), Restart. */
export function RemoteControl() {
  const remote = useRemote()
  const set = useSetRemote()
  const now = useNow(5_000)
  const state = remote.data
  if (remote.isError || state === undefined) return null
  const busy = set.isPending
  return (
    <Section title="Remote Control">
      <Box className="panel" px="md" py="sm">
        <Group gap="sm" wrap="nowrap" align="flex-start">
          {busy ? <Loader size={14} mt={4} /> : <span style={{ width: 9, height: 9, borderRadius: 9, background: DOT[state?.status ?? 'off'], flexShrink: 0, margin: '6px 2px 0' }} />}
          <div style={{ flex: 1, minWidth: 0 }}>
            <Text size="sm" fw={600}>
              {!state ? 'Not in this daemon' : state.status === 'running' ? 'Running' : state.status === 'restarting' ? 'Restarting' : state.status === 'failed' ? 'Stopped' : 'Off'}
            </Text>
            <RemoteDetail state={state} now={now} />
          </div>
          {state && (
            <>
              <Tooltip label="Restart">
                <ActionIcon variant="subtle" color="gray" disabled={!state.enabled || busy} onClick={() => set.mutate({ restart: true })} aria-label="Restart Remote Control">
                  <IconRefresh size={16} />
                </ActionIcon>
              </Tooltip>
              <Tooltip label={state.enabled ? 'Turn off' : 'Turn on'}>
                <Switch checked={state.enabled} disabled={busy} onChange={(e) => set.mutate({ enabled: e.currentTarget.checked })} aria-label="Remote Control on" mt={2} />
              </Tooltip>
            </>
          )}
        </Group>
      </Box>
    </Section>
  )
}

function RemoteDetail({ state, now }: { state: RemoteState | null; now: number }) {
  if (!state) {
    return (
      <Text size="xs" className="muted">
        This daemon predates it: brain daemon restart.
      </Text>
    )
  }
  if (state.status === 'off') {
    return (
      <Text size="xs" className="muted">
        Chat with the brain from claude.ai/code or the Claude app: turn it on.
      </Text>
    )
  }
  if (state.status === 'failed') {
    return (
      <>
        <Text size="xs" c="red">
          {state.lastError}
        </Text>
        <Text size="xs" className="muted" style={{ wordBreak: 'break-word' }}>
          Fix: {state.fix}
        </Text>
      </>
    )
  }
  if (state.status === 'restarting') {
    return (
      <Text size="xs" className="muted" truncate title={state.lastError ?? ''}>
        {state.retryAt ? `Next try ${ago(state.retryAt, now)}` : 'Starting'} · {state.lastError}
      </Text>
    )
  }
  return (
    <>
      {state.url ? (
        <Group gap={6} wrap="nowrap">
          <Anchor href={state.url} target="_blank" rel="noreferrer" size="xs">
            <Group gap={4} wrap="nowrap" component="span">
              Open <IconExternalLink size={12} />
            </Group>
          </Anchor>
          <CopyButton value={state.url} timeout={1500}>
            {({ copied, copy }) => (
              <Tooltip label={copied ? 'Copied' : 'Copy the link'}>
                <ActionIcon variant="subtle" color={copied ? 'teal' : 'gray'} size="xs" onClick={copy} aria-label="Copy the Remote Control link">
                  {copied ? <IconCheck size={12} /> : <IconCopy size={12} />}
                </ActionIcon>
              </Tooltip>
            )}
          </CopyButton>
        </Group>
      ) : (
        <Text size="xs" className="muted">
          Waiting for its claude.ai/code link…
        </Text>
      )}
      <Text size="xs" c="dimmed">
        Since {ago(state.since, now)}
        {state.restarts ? ` · ${state.restarts} restarts` : ''}
      </Text>
    </>
  )
}

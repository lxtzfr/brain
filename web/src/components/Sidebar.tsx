import { ActionIcon, Box, Collapse, Group, Kbd, ScrollArea, Text, Tooltip, UnstyledButton, useMantineColorScheme } from '@mantine/core'
import { useLocalStorage } from '@mantine/hooks'
import { IconAffiliate, IconBrain, IconChecklist, IconChevronRight, IconFolders, IconHome, IconListSearch, IconMoonStars, IconPlugConnected, IconSearch, IconSun } from '@tabler/icons-react'
import { Link, useLocation } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { ago, groupColor, groupOf, noteHref, noteTree, useHydrated, useNotes, useNow, useOverview, type NoteItem, type TreeFolder } from '../api'
import { openPalette } from './CommandPalette'
import classes from './Sidebar.module.css'

const PAGES = [
  { to: '/', label: 'Home', icon: IconHome },
  { to: '/todos', label: 'Todos', icon: IconChecklist },
  { to: '/notes', label: 'All notes', icon: IconListSearch },
  { to: '/graph', label: 'Graph', icon: IconAffiliate },
  { to: '/projects', label: 'Projects', icon: IconFolders },
  { to: '/sources', label: 'Sources', icon: IconPlugConnected },
] as const

export function Sidebar({ live, onNavigate }: { live: boolean; onNavigate: () => void }) {
  // The shell is prerendered at `/`: what depends on the URL waits for hydration, or keeps the shell's state.
  const hydrated = useHydrated()
  const path = useLocation({ select: (l) => l.pathname })
  const current = hydrated ? decodeURIComponent(path) : ''
  const notes = useNotes()
  const tree = notes.data ? noteTree(notes.data) : null
  return (
    <div className={classes.root}>
      <Group justify="space-between" px="sm" pt="md" pb="sm" wrap="nowrap">
        <Group gap={8} wrap="nowrap">
          <div className={classes.logo}>
            <IconBrain size={16} stroke={1.8} />
          </div>
          <Text fw={650} size="sm">
            brain
          </Text>
        </Group>
        <ThemeToggle />
      </Group>

      <Box px="sm" pb="xs">
        <UnstyledButton className={classes.search} onClick={openPalette}>
          <IconSearch size={15} stroke={1.8} />
          <Text size="sm" style={{ flex: 1 }}>
            Search
          </Text>
          <Kbd size="xs">Ctrl K</Kbd>
        </UnstyledButton>
      </Box>

      <Box px="xs">
        {PAGES.map(({ to, label, icon: Icon }) => (
          <Link key={to} to={to} className={classes.item} data-active={current === to || undefined} onClick={onNavigate}>
            <Icon size={17} stroke={1.7} />
            <span>{label}</span>
          </Link>
        ))}
      </Box>

      <Text className="eyebrow" px="md" mt="lg" mb={4}>
        Notes
      </Text>
      <ScrollArea style={{ flex: 1 }} px="xs" scrollbarSize={6}>
        {tree ? <Folder folder={tree} depth={0} current={current} onNavigate={onNavigate} /> : null}
      </ScrollArea>

      <StatusFooter live={live} />
    </div>
  )
}

interface RowProps {
  depth: number
  current: string
  onNavigate: () => void
}

function Folder({ folder, ...row }: RowProps & { folder: TreeFolder }) {
  return (
    <>
      {folder.folders.map((f) => (
        <FolderRow key={f.path} folder={f} {...row} />
      ))}
      {folder.notes.map((n) => (
        <NoteRow key={n.rel} note={n} {...row} />
      ))}
    </>
  )
}

function NoteRow({ note, depth, current, onNavigate }: RowProps & { note: NoteItem }) {
  const href = noteHref(note.rel)
  return (
    <Link
      to={href}
      className={classes.note}
      data-active={current === decodeURIComponent(href) || undefined}
      style={{ paddingLeft: 12 + depth * 14 }}
      title={note.summary || note.rel}
      onClick={onNavigate}
    >
      <span className={classes.dot} style={{ background: `var(--mantine-color-${groupColor(groupOf(note.rel))}-5)` }} />
      <span className={classes.label}>{note.title}</span>
    </Link>
  )
}

/** A folder whose README is its note (a project, a person) reads as that note: one row, a chevron only for the rest. */
function FolderRow({ folder, ...row }: RowProps & { folder: TreeFolder }) {
  const { depth, current } = row
  const readme = folder.notes.find((n) => n.rel === `${folder.path}/README.md`)
  const rest: TreeFolder = readme ? { ...folder, notes: folder.notes.filter((n) => n !== readme) } : folder
  const count = countNotes(rest)
  const inside = current.startsWith(`/notes/${folder.path}/`) && (!readme || current !== decodeURIComponent(noteHref(readme.rel)))
  // Remembered per folder; the inbox and a note's own subnotes start closed.
  const [open, setOpen] = useLocalStorage({ key: `brain.tree.${folder.path}`, defaultValue: folder.name !== 'inbox' && !readme })
  if (readme && count === 0) return <NoteRow note={readme} {...row} />
  const expanded = open || inside
  const chevron = <IconChevronRight size={13} stroke={2} className={classes.chevron} data-open={expanded || undefined} />
  return (
    <>
      {readme ? (
        <Group gap={0} wrap="nowrap" className={classes.split}>
          <UnstyledButton className={classes.toggle} style={{ marginLeft: 2 + depth * 14 }} onClick={() => setOpen(!expanded)} aria-label={`Show the notes in ${folder.name}`}>
            {chevron}
          </UnstyledButton>
          <Link
            to={noteHref(readme.rel)}
            className={classes.note}
            data-active={current === decodeURIComponent(noteHref(readme.rel)) || undefined}
            style={{ paddingLeft: 4, flex: 1, minWidth: 0 }}
            title={readme.summary || readme.rel}
            onClick={row.onNavigate}
          >
            <span className={classes.dot} style={{ background: `var(--mantine-color-${groupColor(groupOf(readme.rel))}-5)` }} />
            <span className={classes.label}>{readme.title}</span>
            <Text span size="xs" c="dimmed" ml="auto">
              {count}
            </Text>
          </Link>
        </Group>
      ) : (
        <UnstyledButton className={classes.folder} style={{ paddingLeft: 6 + depth * 14 }} onClick={() => setOpen(!expanded)}>
          {chevron}
          <span className={classes.label}>{folder.name}</span>
          <Text span size="xs" c="dimmed" ml="auto">
            {count}
          </Text>
        </UnstyledButton>
      )}
      <Collapse expanded={expanded} transitionDuration={120}>
        <Folder folder={rest} {...row} depth={depth + 1} />
      </Collapse>
    </>
  )
}

const countNotes = (folder: TreeFolder): number => folder.notes.length + folder.folders.reduce((n, f) => n + countNotes(f), 0)

function StatusFooter({ live }: { live: boolean }) {
  const overview = useOverview()
  const now = useNow()
  const sync = overview.data?.jobs.find((j) => j.id === 'sync')
  const git = overview.data?.git
  let line: ReactNode = 'Connecting…'
  if (!live) line = 'Daemon unreachable'
  else if (sync?.state === 'running') line = 'Syncing…'
  else if (git && !git.remote) line = 'Local only: no remote'
  else if (sync?.lastRun) line = `${sync.ok ? 'Synced' : 'Sync failed'} ${ago(sync.lastRun, now)}`
  else if (overview.data) line = 'Live'
  return (
    <Group className={classes.footer} gap={8} wrap="nowrap">
      <span className={classes.pulse} data-live={live || undefined} data-error={(live && sync?.ok === false) || undefined} />
      <Text size="xs" c="dimmed" style={{ flex: 1 }} truncate>
        {line}
      </Text>
      {overview.data && (
        <Text size="xs" c="dimmed">
          v{overview.data.version}
        </Text>
      )}
    </Group>
  )
}

function ThemeToggle() {
  const { colorScheme, toggleColorScheme } = useMantineColorScheme()
  return (
    <Tooltip label="Light / dark">
      <ActionIcon variant="subtle" color="gray" size="sm" onClick={toggleColorScheme} aria-label="Switch color scheme">
        {colorScheme === 'dark' ? <IconSun size={15} /> : <IconMoonStars size={15} />}
      </ActionIcon>
    </Tooltip>
  )
}

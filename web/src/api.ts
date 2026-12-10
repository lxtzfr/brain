import { notifications } from '@mantine/notifications'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

// The daemon's answers (lib/server.mjs): its routes are the source of these shapes.
export interface NoteItem {
  rel: string
  title: string
  summary: string
  tags: string[]
  type: string | null
  updated: string | null
  modified: number
}
export interface NoteLink {
  rel: string
  title: string
  summary: string
}
export interface Note {
  rel: string
  title: string
  summary: string
  tags: string[]
  data: Record<string, unknown>
  body: string
  backlinks: NoteLink[]
  file: string
  modified: number
}
export interface Hit {
  rel: string
  title: string
  summary: string
  score: number
  snippet: string
}
export interface Job {
  id: string
  title: string
  schedule: string
  state: 'idle' | 'queued' | 'running'
  lastRun: number | null
  ok: boolean | null
  summary: string | null
  duration: number | null
  nextRun: number
}
export interface Overview {
  version: string
  home: string
  status: { notes: number; inbox: number; errors: number; warnings: number; lastGarden: string | null; days: number | null; due: boolean; reasons: string[] }
  git: { dirty: number; ahead: number; behind: number; remote: boolean } | null
  update: { current: string; latest: string | null; available: boolean }
  report: { rel: string; text: string } | null
  jobs: Job[]
}
export interface Graph {
  nodes: { id: string; title: string; group: string }[]
  links: { source: string; target: string }[]
}
export interface Issue {
  rel: string
  level: 'error' | 'warn'
  message: string
}
export interface Repo {
  /** null: named by the note, not cloned on this machine. */
  path: string | null
  origin: string | null
  web: string | null
  branch: string | null
  active: string | null
}
export interface Project {
  slug: string
  note: string
  title: string
  status: string | null
  summary: string
  repos: Repo[]
}
export interface Projects {
  projects: Project[]
  /** The clones no project note claims. */
  others: Repo[]
}
export interface Source {
  name: string
  fields: Record<string, string>
}
export interface SourceCheck {
  name: string
  state: 'ok' | 'login' | 'missing' | 'unchecked'
  detail?: string
}
export interface Todo {
  rel: string
  line: number
  raw: string
  text: string
  due: string | null
  done: boolean
}
export interface InboxItem {
  line: number
  raw: string
  text: string
}
export interface InboxNote {
  rel: string
  items: InboxItem[]
}
export interface Commit {
  id: string
  at: number
  subject: string
  files: string[]
}

export class ApiError extends Error {}

export async function call<T>(path: string, body?: unknown): Promise<T> {
  const init = body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
  const res = await fetch(path, init)
  const data = await res.json().catch(() => ({ error: `${res.status} ${res.statusText}` }))
  if (!res.ok) throw new ApiError(data.error ?? String(res.status))
  return data as T
}

const get = <T,>(key: unknown[], path: string, enabled = true) => ({ queryKey: key, queryFn: () => call<T>(path), enabled })

export const useOverview = () => useQuery(get<Overview>(['overview'], '/api/overview'))
export const useNotes = () => useQuery(get<NoteItem[]>(['notes'], '/api/notes'))
export const useNote = (rel: string) => useQuery(get<Note>(['note', rel], `/api/note?rel=${encodeURIComponent(rel)}`, Boolean(rel)))
export const useSearch = (q: string) => useQuery({ ...get<Hit[]>(['search', q], `/api/search?q=${encodeURIComponent(q)}&limit=30`, q.trim().length > 0), placeholderData: (prev) => prev })
export const useGraph = () => useQuery(get<Graph>(['graph'], '/api/graph'))
export const useLint = () => useQuery(get<Issue[]>(['lint'], '/api/lint'))
export const useProjects = () => useQuery(get<Projects>(['projects'], '/api/projects'))
export const useSources = () => useQuery(get<Source[]>(['sources'], '/api/sources'))
export const useTodos = () => useQuery(get<Todo[]>(['todos'], '/api/todos'))
export const useInbox = () => useQuery(get<InboxNote[]>(['inbox'], '/api/inbox'))
export const useActivity = () => useQuery(get<Commit[]>(['activity'], '/api/activity?limit=40'))
export const useJobLog = (id: string | null) => useQuery({ ...get<{ text: string }>(['job-log', id], `/api/jobs/log?id=${id}`, id !== null), refetchInterval: 2000 })

const fail = (error: Error) => notifications.show({ color: 'red', title: 'Something went wrong', message: error.message })

export function useCapture() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (text: string) => call<{ rel: string; warning: string | null }>('/api/capture', { text }),
    onSuccess: ({ rel, warning }) => {
      notifications.show({ color: warning ? 'yellow' : 'teal', title: warning ? 'Captured, not committed' : 'Captured', message: warning ?? `In ${rel}, filed at the next tidying.` })
      client.invalidateQueries()
    },
    onError: fail,
  })
}

type Saved = { rel: string; warning: string | null }
const savedOrWarn = ({ warning }: Saved) => warning && notifications.show({ color: 'yellow', title: 'Saved, not committed', message: warning })

export function useAddTodo() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (todo: { text: string; due: string | null }) => call<Saved>('/api/todos/add', todo),
    onSuccess: (saved) => {
      savedOrWarn(saved)
      client.invalidateQueries()
    },
    onError: fail,
  })
}

export function useUpdateTodo() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ todo, action }: { todo: Todo; action: 'check' | 'uncheck' | 'delete' }) => call<Saved>('/api/todos/update', { rel: todo.rel, line: todo.line, raw: todo.raw, action }),
    onSuccess: savedOrWarn,
    // A refused update (the note changed on disk) refetches too: the list shows the note as it is now.
    onSettled: () => client.invalidateQueries(),
    onError: fail,
  })
}

/** Deletes an inbox note, or one capture of it (`item`). */
export function useDeleteInbox() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ rel, item }: { rel: string; item?: InboxItem }) => call<Saved & { removed: boolean }>('/api/inbox/delete', { rel, line: item?.line, raw: item?.raw }),
    onSuccess: savedOrWarn,
    // A refused delete (the note changed on disk) refetches too: the list shows the inbox as it is now.
    onSettled: () => client.invalidateQueries(),
    onError: fail,
  })
}

export function useRunJob() {
  return useMutation({ mutationFn: (id: string) => call('/api/jobs/run', { id }), onError: fail })
}

/** Each tool's access, checked when the page opens: its CLIs run, so a note saved elsewhere does not rerun them. */
export const useSourceAccess = () =>
  useQuery({ queryKey: ['access'], queryFn: () => call<SourceCheck[]>('/api/sources/check', {}), staleTime: 5 * 60_000 })
// Every query but the access checks: those run the tools' CLIs.
const refetchable = { predicate: (q: { queryKey: readonly unknown[] }) => q.queryKey[0] !== 'access' }

/**
 * Follows the daemon's event stream: a note changed on disk refetches what is shown, a job update lands in the
 * overview at once. False while the daemon is unreachable (EventSource retries alone).
 */
export function useEvents(): boolean {
  const client = useQueryClient()
  const [live, setLive] = useState(false)
  useEffect(() => {
    const source = new EventSource('/api/events')
    source.onopen = () => setLive(true)
    source.onerror = () => setLive(false)
    source.addEventListener('changed', () => client.invalidateQueries(refetchable))
    source.addEventListener('remote', (e) => client.setQueryData(['remote'], JSON.parse((e as MessageEvent).data)))
    source.addEventListener('jobs', (e) => {
      const jobs = JSON.parse((e as MessageEvent).data) as Job[]
      client.setQueryData<Overview>(['overview'], (old) => (old ? { ...old, jobs } : old))
      // A job that just ended may have pulled, saved or tidied.
      if (jobs.every((j) => j.state === 'idle')) client.invalidateQueries(refetchable)
    })
    return () => source.close()
  }, [client])
  return live
}

/** False during hydration: the shell is prerendered at `/`, so what depends on the URL renders once this is true. */
export function useHydrated(): boolean {
  const [hydrated, setHydrated] = useState(false)
  useEffect(() => setHydrated(true), [])
  return hydrated
}

/** Re-renders every `everyMs`: relative times move between pushes. */
export function useNow(everyMs = 30_000): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs)
    return () => clearInterval(timer)
  }, [everyMs])
  return now
}

export function ago(ms: number | null, now = Date.now()): string {
  if (!ms) return 'never'
  const diff = Math.round((now - ms) / 1000)
  const abs = Math.abs(diff)
  if (abs < 45) return diff >= 0 ? 'just now' : 'in a moment'
  const [n, unit] = abs < 3600 ? [Math.round(abs / 60), 'min'] : abs < 86400 ? [Math.round(abs / 3600), 'h'] : [Math.round(abs / 86400), 'd']
  return diff >= 0 ? `${n} ${unit} ago` : `in ${n} ${unit}`
}

/** The URL of a note's page. */
export const noteHref = (rel: string) => `/notes/${rel.split('/').map(encodeURIComponent).join('/')}`

export interface TreeFolder {
  name: string
  path: string
  folders: TreeFolder[]
  notes: NoteItem[]
}

/** The notes as folders, README first then by title: what the sidebar shows. */
export function noteTree(notes: NoteItem[]): TreeFolder {
  const root: TreeFolder = { name: '', path: '', folders: [], notes: [] }
  for (const note of notes) {
    const parts = note.rel.split('/')
    let folder = root
    for (const part of parts.slice(0, -1)) {
      let next = folder.folders.find((f) => f.name === part)
      if (!next) {
        next = { name: part, path: folder.path ? `${folder.path}/${part}` : part, folders: [], notes: [] }
        folder.folders.push(next)
      }
      folder = next
    }
    folder.notes.push(note)
  }
  const sort = (folder: TreeFolder) => {
    folder.folders.sort((a, b) => a.name.localeCompare(b.name))
    folder.notes.sort((a, b) => Number(b.rel.endsWith('README.md')) - Number(a.rel.endsWith('README.md')) || a.title.localeCompare(b.title))
    folder.folders.forEach(sort)
  }
  sort(root)
  return root
}

/** Colors per top folder, the same on every page (graph, tree, lists). */
const GROUP_COLORS: Record<string, string> = { me: 'pink', projects: 'teal', people: 'orange', notes: 'accent', root: 'gray' }
const SPARE = ['grape', 'cyan', 'lime', 'yellow', 'red', 'blue']
export function groupColor(group: string): string {
  return GROUP_COLORS[group] ?? SPARE[[...group].reduce((h, c) => h + c.charCodeAt(0), 0) % SPARE.length]!
}
export const groupOf = (rel: string) => (rel.includes('/') ? rel.split('/')[0]! : 'root')

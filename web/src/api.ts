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
export interface Note extends Omit<NoteItem, 'type' | 'updated'> {
  data: Record<string, unknown>
  body: string
  backlinks: NoteLink[]
  file: string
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
export interface Project {
  slug: string
  note: string
  title: string
  status: string | null
  summary: string
  repo: string | null
  path: string | null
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
export const useSearch = (q: string) => useQuery(get<Hit[]>(['search', q], `/api/search?q=${encodeURIComponent(q)}`, q.trim().length > 0))
export const useGraph = () => useQuery(get<Graph>(['graph'], '/api/graph'))
export const useLint = () => useQuery(get<Issue[]>(['lint'], '/api/lint'))
export const useProjects = () => useQuery(get<Project[]>(['projects'], '/api/projects'))
export const useSources = () => useQuery(get<Source[]>(['sources'], '/api/sources'))
export const useJobLog = (id: string | null) => useQuery({ ...get<{ text: string }>(['job-log', id], `/api/jobs/log?id=${id}`, id !== null), refetchInterval: 2000 })

const fail = (error: Error) => notifications.show({ color: 'red', title: 'Failed', message: error.message })

export function useCapture() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (text: string) => call<{ rel: string; warning: string | null }>('/api/capture', { text }),
    onSuccess: ({ rel, warning }) => {
      notifications.show({ color: warning ? 'yellow' : 'green', title: 'Captured', message: warning ?? `Saved in ${rel}` })
      client.invalidateQueries()
    },
    onError: fail,
  })
}

export function useRunJob() {
  return useMutation({ mutationFn: (id: string) => call('/api/jobs/run', { id }), onError: fail })
}

export function useCheckSources() {
  return useMutation({ mutationFn: () => call<SourceCheck[]>('/api/sources/check', {}), onError: fail })
}

/**
 * Follows the daemon's event stream: a note changed on disk refetches what is shown, a job update lands in the
 * overview. False while the daemon is unreachable (EventSource retries alone).
 */
export function useEvents(): boolean {
  const client = useQueryClient()
  const [live, setLive] = useState(false)
  useEffect(() => {
    const source = new EventSource('/api/events')
    source.onopen = () => setLive(true)
    source.onerror = () => setLive(false)
    source.addEventListener('changed', () => client.invalidateQueries())
    source.addEventListener('jobs', (e) => {
      const jobs = JSON.parse((e as MessageEvent).data) as Job[]
      client.setQueryData<Overview>(['overview'], (old) => (old ? { ...old, jobs } : old))
      // A job that just ended may have pulled, saved or tidied.
      if (jobs.every((j) => j.state === 'idle')) client.invalidateQueries({ queryKey: ['overview'] })
    })
    return () => source.close()
  }, [client])
  return live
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
  const [n, unit] = abs < 60 ? [abs, 's'] : abs < 3600 ? [Math.round(abs / 60), 'min'] : abs < 86400 ? [Math.round(abs / 3600), 'h'] : [Math.round(abs / 86400), 'd']
  return diff >= 0 ? `${n} ${unit} ago` : `in ${n} ${unit}`
}

/** The URL of a note's page. */
export const noteHref = (rel: string) => `/notes/${rel.split('/').map(encodeURIComponent).join('/')}`

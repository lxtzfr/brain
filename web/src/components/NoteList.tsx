import { Anchor, Badge, Group, Stack, Text } from '@mantine/core'
import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { noteHref } from '../api'

export interface NoteRow {
  rel: string
  title: string
  summary: string
  tags?: string[]
  extra?: ReactNode
}

/** Notes as title, path and summary, each opening its page. */
export function NoteList({ notes, empty }: { notes: NoteRow[]; empty: string }) {
  if (notes.length === 0) return <Text c="dimmed">{empty}</Text>
  return (
    <Stack gap="sm">
      {notes.map((n) => (
        <div key={n.rel}>
          <Group gap="xs" wrap="nowrap">
            <Anchor component={Link} to={noteHref(n.rel)} fw={500}>
              {n.title}
            </Anchor>
            <Text size="xs" c="dimmed" truncate>
              {n.rel}
            </Text>
            {n.tags?.map((t) => (
              <Badge key={t} size="xs" variant="light">
                {t}
              </Badge>
            ))}
          </Group>
          {n.summary && (
            <Text size="sm" c="dimmed" lineClamp={2}>
              {n.summary}
            </Text>
          )}
          {n.extra}
        </div>
      ))}
    </Stack>
  )
}

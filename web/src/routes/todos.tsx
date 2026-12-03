import { ActionIcon, Anchor, Badge, Box, Button, Checkbox, Collapse, Group, Stack, Text, TextInput, Tooltip, UnstyledButton } from '@mantine/core'
import { IconChevronRight, IconPlus, IconTrash } from '@tabler/icons-react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { groupColor, groupOf, noteHref, useAddTodo, useNotes, useTodos, useUpdateTodo, type Todo } from '../api'
import { Empty, Page, Section } from '../components/Page'

export const Route = createFileRoute('/todos')({ component: TodosPage })

const pad = (n: number) => String(n).padStart(2, '0')
const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const byDue = (a: Todo, b: Todo) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.rel.localeCompare(b.rel) || a.line - b.line

/** What is due first: late, today, coming, then undated; done ones folded at the bottom, to delete or reopen. */
function TodosPage() {
  const todos = useTodos()
  const today = localDate()
  const list = todos.data ?? []
  const open = list.filter((t) => !t.done).sort(byDue)
  const done = list.filter((t) => t.done).sort(byDue)
  const groups = [
    { title: 'Late', color: 'red', items: open.filter((t) => t.due && t.due < today) },
    { title: 'Today', color: 'orange', items: open.filter((t) => t.due === today) },
    { title: 'Coming', color: 'blue', items: open.filter((t) => t.due && t.due > today) },
    { title: 'No date', color: 'gray', items: open.filter((t) => !t.due) },
  ].filter((g) => g.items.length)
  const late = groups.find((g) => g.title === 'Late')?.items.length ?? 0
  return (
    <Page title="Todos" subtitle={todos.data ? `${open.length} to do${late ? ` · ${late} late` : ''} · ${done.length} done` : undefined} width={860}>
      <AddTodo />
      <Stack gap="xl" mt="xl">
        {open.length === 0 && <Empty>{todos.isLoading ? 'Loading…' : 'Nothing to do. Add one above, or tell an agent: it writes them where they belong.'}</Empty>}
        {groups.map((g) => (
          <Section key={g.title} title={<span style={{ color: g.color === 'gray' ? undefined : `var(--mantine-color-${g.color}-6)` }}>{`${g.title} · ${g.items.length}`}</span>}>
            <TodoList items={g.items} today={today} />
          </Section>
        ))}
        {done.length > 0 && <DoneList items={done} today={today} />}
      </Stack>
    </Page>
  )
}

function AddTodo() {
  const add = useAddTodo()
  const [text, setText] = useState('')
  const [due, setDue] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return
    add.mutate({ text, due: due || null }, { onSuccess: () => (setText(''), setDue('')) })
  }
  return (
    <form onSubmit={submit}>
      <Group gap="xs" wrap="nowrap" className="panel" p={8}>
        <TextInput variant="unstyled" px="xs" placeholder="Something to do…" value={text} onChange={(e) => setText(e.currentTarget.value)} style={{ flex: 1 }} aria-label="Todo" />
        <TextInput type="date" size="sm" value={due} onChange={(e) => setDue(e.currentTarget.value)} aria-label="Due date" w={150} />
        <Button type="submit" size="sm" leftSection={<IconPlus size={15} />} loading={add.isPending} disabled={!text.trim()}>
          Add
        </Button>
      </Group>
      <Text size="xs" c="dimmed" mt={6} ml={4}>
        Added to notes/todo.md. A project's todos live in its tracker or its note: they show up here too.
      </Text>
    </form>
  )
}

function TodoList({ items, today }: { items: Todo[]; today: string }) {
  return (
    <Box className="panel" style={{ overflow: 'hidden' }}>
      {items.map((t, i) => (
        <TodoRow key={`${t.rel}:${t.line}:${t.raw}`} todo={t} today={today} first={i === 0} />
      ))}
    </Box>
  )
}

function DoneList({ items, today }: { items: Todo[]; today: string }) {
  const [open, setOpen] = useState(false)
  return (
    <section>
      <UnstyledButton onClick={() => setOpen(!open)} mb="xs">
        <Group gap={4}>
          <IconChevronRight size={13} stroke={2} style={{ transform: open ? 'rotate(90deg)' : undefined, transition: 'transform 120ms' }} />
          <Text className="eyebrow">{`Done · ${items.length}`}</Text>
        </Group>
      </UnstyledButton>
      <Collapse expanded={open}>
        <TodoList items={items} today={today} />
      </Collapse>
    </section>
  )
}

function TodoRow({ todo, today, first }: { todo: Todo; today: string; first: boolean }) {
  const update = useUpdateTodo()
  const notes = useNotes()
  const note = notes.data?.find((n) => n.rel === todo.rel)
  const busy = update.isPending
  const color = todo.done ? 'gray' : !todo.due ? 'gray' : todo.due < today ? 'red' : todo.due === today ? 'orange' : 'blue'
  return (
    <Group gap="sm" wrap="nowrap" px="md" py={10} style={{ borderTop: first ? undefined : '1px solid var(--app-border)', opacity: busy ? 0.5 : 1 }}>
      <Checkbox
        checked={todo.done}
        disabled={busy}
        radius="xl"
        aria-label={todo.done ? 'Mark as not done' : 'Mark as done'}
        onChange={() => update.mutate({ todo, action: todo.done ? 'uncheck' : 'check' })}
      />
      <Text size="sm" style={{ flex: 1, minWidth: 0, textDecoration: todo.done ? 'line-through' : undefined }} c={todo.done ? 'dimmed' : undefined}>
        {todo.text.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, slug: string, label?: string) => label ?? slug)}
      </Text>
      {todo.due && (
        <Badge variant="light" color={color} radius="sm" tt="none" fw={500}>
          {todo.due === today ? 'today' : todo.due}
        </Badge>
      )}
      <Anchor component={Link} to={noteHref(todo.rel)} size="xs" c="dimmed" maw={180} truncate title={todo.rel}>
        <span style={{ display: 'inline-block', width: 7, height: 7, borderRadius: 7, marginRight: 6, background: `var(--mantine-color-${groupColor(groupOf(todo.rel))}-5)` }} />
        {note?.title ?? todo.rel}
      </Anchor>
      <Tooltip label="Delete">
        <ActionIcon variant="subtle" color="gray" size="sm" disabled={busy} onClick={() => update.mutate({ todo, action: 'delete' })} aria-label="Delete">
          <IconTrash size={14} />
        </ActionIcon>
      </Tooltip>
    </Group>
  )
}

import '@mantine/core/styles.css'
import '@mantine/notifications/styles.css'
import { AppShell, Burger, ColorSchemeScript, Group, MantineProvider, NavLink, TextInput, Title, Tooltip, createTheme, mantineHtmlProps } from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { Notifications } from '@mantine/notifications'
import { IconAffiliate, IconCircleFilled, IconFolders, IconHome, IconNotes, IconPlugConnected, IconSearch } from '@tabler/icons-react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { HeadContent, Link, Outlet, Scripts, createRootRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useState, type ReactNode } from 'react'
import { useEvents } from '../api'

const theme = createTheme({ primaryColor: 'violet', fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif', defaultRadius: 'md' })
// The daemon pushes changes (useEvents): no refetch on focus, no retry storm while it restarts.
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 10_000, refetchOnWindowFocus: false } } })

export const Route = createRootRoute({
  head: () => ({
    meta: [{ charSet: 'utf-8' }, { name: 'viewport', content: 'width=device-width, initial-scale=1' }, { title: 'brain' }],
  }),
  shellComponent: RootDocument,
  component: Layout,
})

const PAGES = [
  { to: '/', label: 'Overview', icon: IconHome },
  { to: '/notes', label: 'Notes', icon: IconNotes },
  { to: '/graph', label: 'Graph', icon: IconAffiliate },
  { to: '/projects', label: 'Projects', icon: IconFolders },
  { to: '/sources', label: 'Sources', icon: IconPlugConnected },
] as const

function Layout() {
  const live = useEvents()
  const [opened, { toggle, close }] = useDisclosure()
  const [hydrated, setHydrated] = useState(false)
  useEffect(() => setHydrated(true), [])
  return (
    <AppShell header={{ height: 56 }} navbar={{ width: 200, breakpoint: 'sm', collapsed: { mobile: !opened } }} padding="md">
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between" wrap="nowrap">
          <Group gap="sm" wrap="nowrap">
            <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" />
            <Title order={4}>brain</Title>
            <Tooltip label={live ? 'Live: updates as notes change' : 'Daemon unreachable: reconnecting'}>
              <IconCircleFilled size={10} color={live ? 'var(--mantine-color-green-6)' : 'var(--mantine-color-red-6)'} />
            </Tooltip>
          </Group>
          <SearchBox />
        </Group>
      </AppShell.Header>
      <AppShell.Navbar p="xs">
        {PAGES.map(({ to, label, icon: Icon }) => (
          <NavLink
            // Remounted once hydrated: the shell is prerendered at `/`, and hydration keeps its attributes (Overview lit).
            key={`${to}-${hydrated}`}
            component={Link}
            to={to}
            // The router's match lights the link (Mantine styles data-active): a note's page,
            // /notes/<path>, keeps Notes lit.
            activeOptions={{ exact: to === '/' }}
            activeProps={{ 'data-active': true } as Record<string, unknown>}
            label={label}
            leftSection={<Icon size={18} />}
            onClick={close}
          />
        ))}
      </AppShell.Navbar>
      <AppShell.Main>
        <Outlet />
      </AppShell.Main>
    </AppShell>
  )
}

function SearchBox() {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        navigate({ to: '/notes', search: { q } })
      }}
    >
      <TextInput w={{ base: 180, sm: 320 }} placeholder="Search notes" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} />
    </form>
  )
}

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en" {...mantineHtmlProps}>
      <head>
        <ColorSchemeScript defaultColorScheme="auto" />
        <HeadContent />
      </head>
      <body>
        <MantineProvider theme={theme} defaultColorScheme="auto">
          <QueryClientProvider client={queryClient}>
            <Notifications position="bottom-right" />
            {children}
          </QueryClientProvider>
        </MantineProvider>
        <Scripts />
      </body>
    </html>
  )
}

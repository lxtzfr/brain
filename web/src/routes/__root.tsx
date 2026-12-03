import '@mantine/core/styles.css'
import '@mantine/notifications/styles.css'
import '@mantine/spotlight/styles.css'
import '../styles/global.css'
import { AppShell, Burger, ColorSchemeScript, Group, MantineProvider, Text, mantineHtmlProps } from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { Notifications } from '@mantine/notifications'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { HeadContent, Outlet, Scripts, createRootRoute } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useEvents } from '../api'
import { CommandPalette } from '../components/CommandPalette'
import { Sidebar } from '../components/Sidebar'
import { theme } from '../theme'

// The daemon pushes changes (useEvents): no refetch on focus, no retry storm while it restarts.
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 10_000, refetchOnWindowFocus: false } } })

export const Route = createRootRoute({
  head: () => ({
    meta: [{ charSet: 'utf-8' }, { name: 'viewport', content: 'width=device-width, initial-scale=1' }, { title: 'brain' }],
    links: [{ rel: 'icon', href: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="9" fill="%234f63e6"/><circle cx="16" cy="16" r="6" fill="white"/></svg>' }],
  }),
  shellComponent: RootDocument,
  component: Layout,
})

function Layout() {
  const live = useEvents()
  const [opened, { toggle, close }] = useDisclosure()
  return (
    <AppShell header={{ height: { base: 52, sm: 0 } }} navbar={{ width: 264, breakpoint: 'sm', collapsed: { mobile: !opened } }} padding={0} layout="alt">
      <AppShell.Header hiddenFrom="sm" withBorder>
        <Group h="100%" px="md" gap="sm">
          <Burger opened={opened} onClick={toggle} size="sm" />
          <Text fw={650}>brain</Text>
        </Group>
      </AppShell.Header>
      <AppShell.Navbar withBorder={false}>
        <Sidebar live={live} onNavigate={close} />
      </AppShell.Navbar>
      <AppShell.Main style={{ background: 'var(--app-bg)' }}>
        <Outlet />
      </AppShell.Main>
      <CommandPalette />
    </AppShell>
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

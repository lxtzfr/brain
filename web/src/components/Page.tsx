import { Box, Group, Text, Title } from '@mantine/core'
import type { ReactNode } from 'react'

/** A page's frame: a title row (with its actions) above the content, centred up to `width`. */
export function Page({ title, subtitle, actions, width = 1080, children }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; width?: number | string; children: ReactNode }) {
  return (
    <Box maw={width} mx="auto" px={{ base: 'md', sm: 40 }} py={{ base: 'md', sm: 36 }}>
      <Group justify="space-between" align="flex-end" mb={28} gap="md">
        <div>
          <Title order={1} fz={28} lts="-0.02em">
            {title}
          </Title>
          {subtitle && (
            <Text className="muted" mt={4}>
              {subtitle}
            </Text>
          )}
        </div>
        {actions}
      </Group>
      {children}
    </Box>
  )
}

/** A titled block inside a page. */
export function Section({ title, right, children }: { title: ReactNode; right?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <Group justify="space-between" mb="xs">
        <Text className="eyebrow">{title}</Text>
        {right}
      </Group>
      {children}
    </section>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <Text size="sm" className="muted" py="md">
      {children}
    </Text>
  )
}

import { createTheme, type MantineColorsTuple } from '@mantine/core'

// One accent (a warm indigo) over quiet neutrals: the notes are the content, the chrome stays out of the way.
const accent: MantineColorsTuple = ['#eef0ff', '#dde1fd', '#b8c0f6', '#919ef0', '#6f80ea', '#5a6de7', '#4f63e6', '#4053cd', '#3749b8', '#2a3ea3']
// A neutral dark scale (Mantine's default leans blue): surfaces from #0e0f12 up.
const dark: MantineColorsTuple = ['#d5d7dc', '#a9adb6', '#7d828d', '#5c616b', '#3a3e46', '#2a2d34', '#1d1f24', '#16181c', '#111215', '#0c0d0f']

export const theme = createTheme({
  primaryColor: 'accent',
  colors: { accent, dark },
  primaryShade: { light: 6, dark: 4 },
  fontFamily: "'Inter Variable', Inter, 'Segoe UI Variable Text', 'Segoe UI', system-ui, -apple-system, sans-serif",
  fontFamilyMonospace: "'JetBrains Mono', 'Cascadia Code', ui-monospace, SFMono-Regular, Menlo, monospace",
  headings: { fontWeight: '650', fontFamily: "'Inter Variable', Inter, 'Segoe UI Variable Display', 'Segoe UI', system-ui, sans-serif" },
  defaultRadius: 'md',
  cursorType: 'pointer',
  components: {
    Tooltip: { defaultProps: { openDelay: 300, withArrow: true } },
  },
})

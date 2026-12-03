import { Anchor, Typography } from '@mantine/core'
import { Link } from '@tanstack/react-router'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

/** A note's body: the daemon already rewrote its note links to /notes/<path> (#broken when they lead nowhere). */
export function Markdown({ text }: { text: string }) {
  return (
    <Typography>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href = '', children }) => {
            if (href === '#broken') {
              return (
                <Anchor c="red" title="Broken link: no note has this name" underline="always">
                  {children}
                </Anchor>
              )
            }
            if (href.startsWith('/notes/')) {
              return (
                <Anchor component={Link} to={decodeURI(href)}>
                  {children}
                </Anchor>
              )
            }
            return (
              <Anchor href={href} target="_blank" rel="noreferrer">
                {children}
              </Anchor>
            )
          },
        }}
      >
        {text}
      </ReactMarkdown>
    </Typography>
  )
}

import { Link } from '@tanstack/react-router'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

/** A note's body as a reading column. The daemon already rewrote note links to /notes/<path> (#broken: none). */
export function Markdown({ text }: { text: string }) {
  return (
    <div className="prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href = '', children }) => {
            if (href === '#broken') {
              return (
                <a className="broken" title="No note has this name yet">
                  {children}
                </a>
              )
            }
            if (href.startsWith('/notes/')) return <Link to={decodeURI(href)}>{children}</Link>
            return (
              <a href={href} target="_blank" rel="noreferrer">
                {children}
              </a>
            )
          },
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  )
}

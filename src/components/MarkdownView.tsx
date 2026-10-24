import { useMemo } from 'react'
import { parseMarkdown, type Block, type Inline } from '../lib/markdown'

/** Markdown'ı React öğeleriyle çizer; dangerouslySetInnerHTML kullanılmaz. */
export function MarkdownView({ source }: { source: string }) {
  const blocks = useMemo(() => parseMarkdown(source), [source])
  if (!source.trim()) return <p className="muted">Önizlenecek bir şey yok.</p>
  return <div className="markdown">{blocks.map(renderBlock)}</div>
}

function renderBlock(block: Block, key: number) {
  switch (block.type) {
    case 'heading': {
      const Tag = `h${block.level + 1}` as 'h2' | 'h3' | 'h4' // h1 sayfa başlığına ayrıldı
      return <Tag key={key}>{renderInlines(block.children)}</Tag>
    }
    case 'paragraph':
      return <p key={key}>{renderInlines(block.children)}</p>
    case 'quote':
      return <blockquote key={key}>{renderInlines(block.children)}</blockquote>
    case 'code':
      return (
        <pre key={key}>
          <code>{block.text}</code>
        </pre>
      )
    case 'hr':
      return <hr key={key} />
    case 'list': {
      const Tag = block.ordered ? 'ol' : 'ul'
      return (
        <Tag key={key}>
          {block.items.map((item, i) => (
            <li key={i} className={item.checked !== null ? 'todo' : undefined}>
              {item.checked !== null && <input type="checkbox" checked={item.checked} readOnly tabIndex={-1} />}
              {renderInlines(item.children)}
            </li>
          ))}
        </Tag>
      )
    }
  }
}

function renderInlines(inlines: Inline[]) {
  return inlines.map((node, i) => {
    switch (node.type) {
      case 'text':
        return <span key={i}>{node.text}</span>
      case 'strong':
        return <strong key={i}>{renderInlines(node.children)}</strong>
      case 'em':
        return <em key={i}>{renderInlines(node.children)}</em>
      case 'code':
        return <code key={i}>{node.text}</code>
      case 'link':
        return (
          <a key={i} href={node.href} target="_blank" rel="noopener noreferrer nofollow" referrerPolicy="no-referrer">
            {node.text}
          </a>
        )
    }
  })
}

import { describe, expect, it } from 'vitest'
import { parseInline, parseMarkdown, safeHref, toPlainText } from './markdown'

describe('markdown — temel', () => {
  it('başlık, liste, yapılacaklar ve kod bloğunu ayrıştırır', () => {
    const blocks = parseMarkdown('# Plan\n\n- süt\n- [x] ekmek\n- [ ] çay\n\n1. bir\n2. iki\n\n```\nconst x = 1\n```')
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'list', 'list', 'code'])
    const todo = blocks[1]
    expect(todo.type === 'list' && todo.items.map((i) => i.checked)).toEqual([null, true, false])
    expect(blocks[2].type === 'list' && blocks[2].ordered).toBe(true)
    expect(blocks[3]).toEqual({ type: 'code', text: 'const x = 1' })
  })

  it('satır içi biçimleri ayrıştırır', () => {
    expect(parseInline('**kalın** ve *italik* ve `kod`')).toEqual([
      { type: 'strong', children: [{ type: 'text', text: 'kalın' }] },
      { type: 'text', text: ' ve ' },
      { type: 'em', children: [{ type: 'text', text: 'italik' }] },
      { type: 'text', text: ' ve ' },
      { type: 'code', text: 'kod' },
    ])
  })

  it('bağlantıları ve çıplak URLleri tanır, sondaki noktalamayı dışarıda bırakır', () => {
    const inl = parseInline('Bak: https://ornek.com/a. Ya da [site](https://ornek.com)')
    expect(inl.filter((i) => i.type === 'link')).toEqual([
      { type: 'link', href: 'https://ornek.com/a', text: 'https://ornek.com/a' },
      { type: 'link', href: 'https://ornek.com/', text: 'site' },
    ])
  })
})

describe('markdown — XSS güvenliği', () => {
  it('HTML etiketleri metin olarak kalır', () => {
    const blocks = parseMarkdown('<script>alert(1)</script>\n<img src=x onerror=alert(1)>')
    expect(blocks).toEqual([
      {
        type: 'paragraph',
        children: [{ type: 'text', text: '<script>alert(1)</script>\n<img src=x onerror=alert(1)>' }],
      },
    ])
  })

  it('javascript: ve data: bağlantılarını reddeder', () => {
    expect(safeHref('javascript:alert(1)')).toBeNull()
    expect(safeHref('JaVaScRiPt:alert(1)')).toBeNull()
    expect(safeHref('data:text/html,<script>alert(1)</script>')).toBeNull()
    expect(safeHref('https://ornek.com')).toBe('https://ornek.com/')
    const inl = parseInline('[tıkla](javascript:alert(1))')
    expect(inl.every((i) => i.type === 'text')).toBe(true)
  })
})

describe('toPlainText', () => {
  it('işaretleri atar', () => {
    expect(toPlainText('# Plan\n\n**kalın** ve [site](https://a.com)\n\n- [x] süt\n- çay')).toBe(
      'Plan kalın ve site süt · çay',
    )
  })
})

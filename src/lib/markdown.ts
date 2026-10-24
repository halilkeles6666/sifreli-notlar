/**
 * Küçük ve güvenli Markdown ayrıştırıcısı.
 *
 * Çıktı HTML dizesi değil, bir sözdizimi ağacıdır; React bunu metin düğümleri
 * olarak çizer. Yani nottaki <script>, <img onerror> gibi her şey düz metin
 * olarak görünür. Uçtan uca şifreli bir uygulamada XSS, bellekteki açık
 * anahtarı çalmanın en kısa yolu olduğu için innerHTML hiç kullanılmaz.
 *
 * Desteklenen: # başlıklar, **kalın**, *italik*, `kod`, ``` kod blokları,
 * - / 1. listeler, - [ ] / - [x] yapılacaklar, > alıntı, --- ayraç,
 * [metin](https://...) ve çıplak https:// bağlantıları.
 */

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'strong'; children: Inline[] }
  | { type: 'em'; children: Inline[] }
  | { type: 'code'; text: string }
  | { type: 'link'; href: string; text: string }

export interface ListItem {
  checked: boolean | null
  children: Inline[]
}

export type Block =
  | { type: 'heading'; level: 1 | 2 | 3; children: Inline[] }
  | { type: 'paragraph'; children: Inline[] }
  | { type: 'list'; ordered: boolean; items: ListItem[] }
  | { type: 'code'; text: string }
  | { type: 'quote'; children: Inline[] }
  | { type: 'hr' }

const SAFE_PROTOCOLS = ['http:', 'https:', 'mailto:']

/** Yalnızca http(s) ve mailto bağlantılarına izin verir; javascript:, data: vb. reddedilir. */
export function safeHref(raw: string): string | null {
  try {
    const url = new URL(raw)
    return SAFE_PROTOCOLS.includes(url.protocol) ? url.href : null
  } catch {
    return null
  }
}

const INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+?\*\*)|(\*[^*\s][^*\n]*?\*)|(\[[^\]\n]+\]\([^)\s]+\))|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g

export function parseInline(text: string): Inline[] {
  const out: Inline[] = []
  let last = 0
  const push = (t: string) => {
    if (!t) return
    const prev = out[out.length - 1]
    if (prev?.type === 'text') prev.text += t
    else out.push({ type: 'text', text: t })
  }
  for (const m of text.matchAll(INLINE)) {
    const [whole, code, strong, em, link, bare] = m
    push(text.slice(last, m.index))
    last = m.index + whole.length
    if (code) out.push({ type: 'code', text: code.slice(1, -1) })
    else if (strong) out.push({ type: 'strong', children: parseInline(strong.slice(2, -2)) })
    else if (em) out.push({ type: 'em', children: parseInline(em.slice(1, -1)) })
    else if (link) {
      const [, label, href] = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(link)!
      const safe = safeHref(href)
      if (safe) out.push({ type: 'link', href: safe, text: label })
      else push(link) // güvensiz bağlantı düz metin olarak kalır
    } else if (bare) {
      const safe = safeHref(bare)
      if (safe) out.push({ type: 'link', href: safe, text: bare })
      else push(bare)
    }
  }
  push(text.slice(last))
  return out
}

const LIST_ITEM = /^\s*(?:([-*+])|(\d+)[.)])\s+(?:\[([ xX])\]\s+)?(.*)$/

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const blocks: Block[] = []
  let para: string[] = []

  const flushPara = () => {
    if (para.length) blocks.push({ type: 'paragraph', children: parseInline(para.join('\n')) })
    para = []
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]

    if (line.trimStart().startsWith('```')) {
      flushPara()
      const code: string[] = []
      while (++i < lines.length && !lines[i].trimStart().startsWith('```')) code.push(lines[i])
      blocks.push({ type: 'code', text: code.join('\n') })
      continue
    }
    if (!line.trim()) {
      flushPara()
      continue
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line)
    if (heading) {
      flushPara()
      blocks.push({ type: 'heading', level: heading[1].length as 1 | 2 | 3, children: parseInline(heading[2]) })
      continue
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flushPara()
      blocks.push({ type: 'hr' })
      continue
    }
    if (line.startsWith('>')) {
      flushPara()
      const quote = [line.replace(/^>\s?/, '')]
      while (i + 1 < lines.length && lines[i + 1].startsWith('>')) quote.push(lines[++i].replace(/^>\s?/, ''))
      blocks.push({ type: 'quote', children: parseInline(quote.join('\n')) })
      continue
    }
    const item = LIST_ITEM.exec(line)
    if (item) {
      flushPara()
      const ordered = !!item[2]
      const items: ListItem[] = []
      let m: RegExpExecArray | null = item
      while (m && !!m[2] === ordered) {
        items.push({ checked: m[3] === undefined ? null : m[3] !== ' ', children: parseInline(m[4]) })
        if (i + 1 >= lines.length) break
        m = LIST_ITEM.exec(lines[i + 1])
        if (m && !!m[2] === ordered) i++
      }
      blocks.push({ type: 'list', ordered, items })
      continue
    }
    para.push(line)
  }
  flushPara()
  return blocks
}

function inlineText(inlines: Inline[]): string {
  return inlines
    .map((n) => (n.type === 'strong' || n.type === 'em' ? inlineText(n.children) : n.text))
    .join('')
}

/** Markdown işaretlerini atıp düz metin döndürür (not listesindeki özet için). */
export function toPlainText(source: string): string {
  return parseMarkdown(source)
    .map((b) => {
      switch (b.type) {
        case 'heading':
        case 'paragraph':
        case 'quote':
          return inlineText(b.children)
        case 'list':
          return b.items.map((i) => inlineText(i.children)).join(' · ')
        case 'code':
          return b.text
        case 'hr':
          return ''
      }
    })
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}

import * as Y from 'yjs'

/** Titel ist die erste Zeile mit Text, der Rest dient als Vorschau und Suchtext. */
export function textOf(doc: Y.Doc): { title: string; body: string } {
  const lines: string[] = []
  const walk = (el: Y.XmlFragment | Y.XmlElement) => {
    let line = ''
    let leaf = false
    for (const c of el.toArray()) {
      if (c instanceof Y.XmlText) {
        leaf = true
        for (const d of c.toDelta()) line += typeof d.insert === 'string' ? d.insert : ''
      } else if (c instanceof Y.XmlElement) {
        if (c.nodeName === 'hardBreak') line += ' '
        else walk(c)
      }
    }
    if (leaf && line.trim()) lines.push(line.trim())
  }
  walk(doc.getXmlFragment('default'))
  return { title: (lines[0] || '').slice(0, 200), body: lines.slice(1).join('\n').slice(0, 100000) }
}

export const toB64 = (u: Uint8Array) => {
  let s = ''
  for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192))
  return btoa(s)
}
export const fromB64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))

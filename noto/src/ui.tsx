import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { X } from 'lucide-preact'

export const go = (hash: string) => { location.hash = hash }
export function useRoute() {
  const [r, set] = useState(location.hash.slice(1) || '/')
  useEffect(() => {
    const f = () => set(location.hash.slice(1) || '/')
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])
  return r
}

export function when(iso: string) {
  const d = new Date(iso), now = new Date()
  const s = (now.getTime() - d.getTime()) / 1000
  if (s < 60) return 'Gerade eben'
  if (s < 3600) return `Vor ${Math.floor(s / 60)} Min.`
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const days = Math.round((day(now) - day(d)) / 864e5)
  if (days === 0) return d.toLocaleTimeString('de', { hour: '2-digit', minute: '2-digit' })
  if (days === 1) return 'Gestern'
  if (days < 7) return d.toLocaleDateString('de', { weekday: 'long' })
  return d.toLocaleDateString('de', { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' })
}

export function Sheet({ title, close, children }: { title: string; close: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current!.showModal() }, [])
  return (
    <dialog ref={ref} class="sheet" aria-label={title} onClose={close}
      onClick={e => { if (e.target === ref.current) ref.current!.close() }}>
      <div class="sheet-in">
        <header><h2>{title}</h2><button class="icon" aria-label="Schließen" onClick={() => ref.current!.close()}><X /></button></header>
        {children}
      </div>
    </dialog>
  )
}

export interface Item { label: string; icon: any; run: () => void; danger?: boolean }
export function Menu({ title, items, close }: { title: string; items: Item[]; close: () => void }) {
  return (
    <Sheet title={title} close={close}>
      <div class="rows">
        {items.map(({ label, icon: I, run, danger }) => (
          <button key={label} class={'row' + (danger ? ' danger' : '')} onClick={() => { close(); run() }}><I /><span>{label}</span></button>
        ))}
      </div>
    </Sheet>
  )
}

export function Ask({ title, text, yes, run, close, danger = true }: { title: string; text: string; yes: string; run: () => void; close: () => void; danger?: boolean }) {
  return (
    <Sheet title={title} close={close}>
      <p class="muted">{text}</p>
      <div class="pair">
        <button class="btn soft" onClick={close}>Abbrechen</button>
        <button class={'btn' + (danger ? ' danger' : '')} onClick={() => { close(); run() }}>{yes}</button>
      </div>
    </Sheet>
  )
}

export function Prompt({ title, label, value = '', yes, run, close, type = 'text', placeholder }: {
  title: string; label: string; value?: string; yes: string; run: (v: string) => void; close: () => void; type?: 'text' | 'url'; placeholder?: string
}) {
  const [v, set] = useState(value)
  return (
    <Sheet title={title} close={close}>
      <form onSubmit={e => { e.preventDefault(); if (v.trim()) { close(); run(v.trim()) } }}>
        <label class="field"><span>{label}</span>
          <input type="text" inputMode={type} value={v} placeholder={placeholder} maxLength={type === 'url' ? 2000 : 60}
            autoFocus onInput={e => set(e.currentTarget.value)} /></label>
        <button class="btn" disabled={!v.trim()}>{yes}</button>
      </form>
    </Sheet>
  )
}

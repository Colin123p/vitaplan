import { useEffect, useState } from 'preact/hooks'
import type { User, RealtimeChannel } from '@supabase/supabase-js'
import { supa, call, CallError } from './supa'
import { kvGet, kvSet, kvClear } from './kv'
import { NoteSync, dirty, docName } from './sync'

export type Role = 'owner' | 'edit' | 'view'
export interface Person { id: string; name: string; color: number; role: Role; invite: boolean }
export interface Note {
  id: string; title: string; body: string; chan: string; owner: string
  created: string; updated: string; deleted: string | null; editor: string | null
  role: Role; invite: boolean; favorite: boolean; archived: boolean; folder: string | null
  opened: string | null; linked: boolean; people: Person[]
}
export interface Folder { id: string; name: string }
export interface Me { id: string; name: string; color: number }
interface Data { me: Me; folders: Folder[]; notes: Note[] }
interface Op { fn: string; args: Record<string, any>; at: string }

export const S = {
  phase: 'start' as 'start' | 'out' | 'in',
  uid: '',
  email: '' as string | undefined,
  guest: false,
  /** Während „Passwort zurücksetzen“ ist man schon angemeldet, aber noch nicht fertig. */
  hold: false,
  data: { me: { id: '', name: '', color: 0 }, folders: [], notes: [] } as Data,
  fresh: false, // Liste kam mindestens einmal vom Server
  toast: null as null | { text: string; action?: string; run?: () => void },
}

const subs = new Set<() => void>()
export const emit = () => subs.forEach(f => f())
export function useStore() {
  const [, set] = useState(0)
  useEffect(() => { const f = () => set(n => n + 1); subs.add(f); f(); return () => void subs.delete(f) }, [])
  return S
}

let toastTimer = 0
export function toast(text: string, action?: string, run?: () => void) {
  S.toast = { text, action, run }
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => { S.toast = null; emit() }, action ? 6000 : 3000)
  emit()
}
export function clearToast() { S.toast = null; emit() }

// Warteschlange -------------------------------------------------------------
// Jede Aktion wirkt sofort auf dem Gerät und wird der Reihe nach übertragen,
// auch erst nach einem Neustart oder wenn wieder Internet da ist.

const opsKey = 'noto-ops'
let ops: Op[] = JSON.parse(localStorage.getItem(opsKey) || '[]')
const saveOps = () => localStorage.setItem(opsKey, JSON.stringify(ops))
let base: Data = S.data // letzter Stand vom Server

function apply(d: Data, { fn, args: a, at }: Op): Data {
  const note = (f: (n: Note) => Note) => ({ ...d, notes: d.notes.map(n => (n.id === a.p_id ? f(n) : n)) })
  switch (fn) {
    case 'create_note':
      if (d.notes.some(n => n.id === a.p_id)) return d
      return { ...d, notes: [...d.notes, {
        id: a.p_id, title: '', body: '', chan: '', owner: d.me.id, created: at, updated: at, deleted: null,
        editor: d.me.id, role: 'owner', invite: false, favorite: false, archived: false, folder: a.p_folder ?? null,
        opened: at, linked: false, people: [{ ...d.me, role: 'owner', invite: false }],
      }] }
    case 'set_note_state':
      return note(n => ({ ...n, favorite: a.p_favorite ?? n.favorite, archived: a.p_archived ?? n.archived, opened: a.p_opened ? at : n.opened }))
    case 'set_note_folder': return note(n => ({ ...n, folder: a.p_folder }))
    case 'trash_note': return note(n => ({ ...n, deleted: a.p_trashed ? at : null }))
    case 'purge_note': return { ...d, notes: d.notes.filter(n => n.id !== a.p_id) }
    case 'save_folder':
      return { ...d, folders: [...d.folders.filter(f => f.id !== a.p_id), { id: a.p_id, name: a.p_name }].sort((x, y) => x.name.localeCompare(y.name)) }
    case 'delete_folder':
      return { ...d, folders: d.folders.filter(f => f.id !== a.p_id), notes: d.notes.map(n => (n.folder === a.p_id ? { ...n, folder: null } : n)) }
    case 'save_profile': return { ...d, me: { ...d.me, name: a.p_name, color: a.p_color } }
  }
  return d
}

// Titel und Vorschau einer gerade bearbeiteten Notiz, bis der Server sie bestätigt.
const texts = new Map<string, { title: string; body: string; updated: string }>()

function rebuild() {
  let d = ops.reduce(apply, base)
  if (texts.size) d = { ...d, notes: d.notes.map(n => {
    const t = texts.get(n.id)
    return t ? { ...n, ...t, editor: S.uid } : n
  }) }
  S.data = d
  emit()
}

export function setText(id: string, title: string, body: string) {
  texts.set(id, { title, body, updated: new Date().toISOString() })
  rebuild()
  void persistTexts()
}
let textTimer = 0
function persistTexts() {
  clearTimeout(textTimer)
  textTimer = window.setTimeout(() => void kvSet('texts', [...texts]), 500)
}

export function act(fn: string, args: Record<string, any>) {
  ops.push({ fn, args, at: new Date().toISOString() })
  saveOps()
  rebuild()
  flush().catch(() => {}) // offline: bleibt in der Warteschlange
}

let flushing: Promise<void> | null = null
/** Überträgt die Warteschlange. Kehrt zurück, wenn sie leer ist, sonst Fehler. */
export function flush(): Promise<void> {
  return (flushing ??= (async () => {
    await null // sonst endet eine leere Warteschlange, bevor `flushing` gesetzt ist, und blockiert für immer
    try {
      while (ops.length) {
        const op = ops[0]
        try { await call(op.fn, op.args) } catch (e) {
          if (!(e instanceof CallError && e.final)) throw e
          toast('Diese Änderung ist nicht mehr möglich.')
        }
        // Das Ergebnis bleibt sichtbar, bis die nächste Liste vom Server kommt.
        base = apply(base, op)
        ops.shift()
        saveOps()
      }
    } finally { flushing = null }
  })())
}
const settled = () => flush()

// Liste ---------------------------------------------------------------------

let loading = false, more = false
export async function refresh(): Promise<void> {
  if (S.phase !== 'in') return
  if (loading) { more = true; return }
  loading = true
  try {
    await flush()
    const uid = S.uid
    const d = await call<Data>('my_notes')
    if (S.uid !== uid || !d.me) return
    const gone = base.notes.filter(n => !d.notes.some(x => x.id === n.id))
    base = d
    S.fresh = true
    const waiting = new Set(dirty.all())
    for (const [id, t] of texts) {
      const n = d.notes.find(x => x.id === id)
      if (!n || !waiting.has(id) || n.updated > t.updated) texts.delete(id)
    }
    rebuild()
    void kvSet('list', d)
    for (const n of gone) if (!ops.some(o => o.args.p_id === n.id)) {
      indexedDB.deleteDatabase(docName(uid, n.id))
      dirty.set(n.id, false)
    }
    void catchUp()
  } catch { /* offline: der nächste Anlass versucht es wieder */ } finally {
    loading = false
    if (more) { more = false; void refresh() }
  }
}
let refreshTimer = 0
const refreshSoon = () => { if (!refreshTimer) refreshTimer = window.setTimeout(() => { refreshTimer = 0; void refresh() }, 150) }

// Offline geänderte Notizen hochladen, auch wenn sie gerade nicht offen sind.
let open: NoteSync | null = null
let catching = false
async function catchUp() {
  if (catching) return
  catching = true
  try {
    for (const id of dirty.all()) {
      if (open?.id === id) continue
      const n = S.data.notes.find(x => x.id === id)
      if (!n) { dirty.set(id, false); continue }
      const s = new NoteSync(S.uid, id, () => n.role !== 'view', settled)
      await s.load()
      await s.close()
    }
  } finally { catching = false }
}

export function openNote(id: string): NoteSync {
  const role = () => S.data.notes.find(n => n.id === id)?.role
  const s = new NoteSync(S.uid, id, () => { const r = role(); return r === 'owner' || r === 'edit' }, settled)
  open = s
  s.open(S.data.notes.find(n => n.id === id)?.chan || '')
  return s
}
export async function closeNote(s: NoteSync) {
  await s.close()
  if (open === s) open = null
}

// Anmeldung -----------------------------------------------------------------

let mine: RealtimeChannel | null = null
async function enter(user: Pick<User, 'id' | 'email' | 'is_anonymous'>) {
  S.email = user.email || undefined
  S.guest = !!user.is_anonymous
  if (S.uid === user.id && S.phase === 'in') return emit()
  S.uid = user.id
  localStorage.setItem('noto-user', JSON.stringify({ id: user.id, email: user.email, is_anonymous: user.is_anonymous }))
  base = (await kvGet<Data>('list')) ?? { me: { id: user.id, name: '', color: 0 }, folders: [], notes: [] }
  for (const [k, v] of (await kvGet<[string, any][]>('texts')) ?? []) texts.set(k, v)
  if (base.me.id !== user.id) base = { me: { id: user.id, name: '', color: 0 }, folders: [], notes: [] }
  S.phase = 'in'
  rebuild()
  void refresh()
  await supa.realtime.setAuth().catch(() => {})
  mine = supa.channel('user:' + user.id, { config: { private: true } })
    .on('broadcast', { event: 'changed' }, refreshSoon)
    .subscribe(s => { if (s === 'SUBSCRIBED') refreshSoon() })
}

async function forget() {
  if (mine) void supa.removeChannel(mine)
  mine = null
  const ids = [...new Set([...base.notes, ...S.data.notes].map(n => n.id))]
  for (const id of ids) indexedDB.deleteDatabase(docName(S.uid, id))
  await kvClear()
  for (const k of [opsKey, 'noto-dirty', 'noto-user']) localStorage.removeItem(k)
  ops = []
  texts.clear()
  base = { me: { id: '', name: '', color: 0 }, folders: [], notes: [] }
  Object.assign(S, { phase: 'out', uid: '', email: undefined, guest: false, data: base, fresh: false })
  if (!location.hash.startsWith('#/s/')) location.hash = '/'
  emit()
}

export async function boot() {
  const { data } = await supa.auth.getSession()
  const cached = localStorage.getItem('noto-user')
  if (data.session) await enter(data.session.user)
  // Ohne Internet lässt sich eine abgelaufene Anmeldung nicht erneuern, die Notizen bleiben trotzdem nutzbar.
  else if (cached && localStorage.getItem('noto-auth')) await enter(JSON.parse(cached))
  else { S.phase = 'out'; emit() }
  supa.auth.onAuthStateChange((event, session) => {
    // Nicht innerhalb des Rückrufs auf supabase zugreifen, sonst blockiert es sich selbst.
    setTimeout(() => {
      if (event === 'SIGNED_OUT') { if (S.phase === 'in') void forget() }
      else if (session && !S.hold) void enter(session.user)
    })
  })
  window.addEventListener('online', refreshSoon)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshSoon() })
  setInterval(() => { if (ops.length || dirty.all().length) void refresh() }, 15000)
}

export const unsynced = () => ops.length > 0 || dirty.all().length > 0
export async function logout() {
  await supa.auth.signOut({ scope: 'local' })
  if (S.phase === 'in') await forget()
}
export async function deleteAccount() {
  await call('delete_account')
  await logout()
}
export async function finishHold() {
  S.hold = false
  const { data } = await supa.auth.getSession()
  if (data.session) await enter(data.session.user)
}

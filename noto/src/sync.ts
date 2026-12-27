import * as Y from 'yjs'
import { IndexeddbPersistence } from 'y-indexeddb'
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from 'y-protocols/awareness'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supa, call, CallError } from './supa'
import { textOf, toB64, fromB64 } from './text'

const CLIENT = crypto.randomUUID()
const COMPACT_AT = 60

// Notizen mit Änderungen, die der Server noch nicht bestätigt hat.
const dirtyKey = 'noto-dirty'
export const dirty = {
  all: (): string[] => JSON.parse(localStorage.getItem(dirtyKey) || '[]'),
  set(id: string, on: boolean) {
    const s = new Set(dirty.all())
    if (s.has(id) === on) return
    on ? s.add(id) : s.delete(id)
    localStorage.setItem(dirtyKey, JSON.stringify([...s]))
  },
}

export const docName = (uid: string, id: string) => `noto-doc-${uid}-${id}`
const closing = new Map<string, Promise<unknown>>()

export type Status = 'loading' | 'saving' | 'saved' | 'offline'

/**
 * Hält eine Notiz mit dem Server gleich.
 *
 * `doc` ist die Fassung auf diesem Gerät, `server` spiegelt, was der Server
 * sicher hat. Hochgeladen wird immer der Unterschied der beiden. Damit gibt es
 * nur einen Weg für Tippen, Offline-Änderungen und Wiederholungen.
 */
export class NoteSync {
  doc = new Y.Doc()
  awareness = new Awareness(this.doc)
  status: Status = 'loading'
  onstatus = () => {}
  /** Gespeicherte lokale Fassung ist eingelesen */
  local: Promise<unknown>
  /** Mindestens einmal mit dem Server abgeglichen */
  loaded = false

  private server = new Y.Doc()
  private idb: IndexeddbPersistence
  private chan = ''
  private channels: RealtimeChannel[] = []
  private opened = false
  private joined = false
  private timer = 0
  private retry = 0
  private poll = 0
  private fix = 0
  private busy = false
  private again = false
  private dead = false
  private known = ''
  private awareTimer = 0

  constructor(uid: string, public id: string, private canEdit: () => boolean, private ready: () => Promise<unknown>) {
    this.idb = new IndexeddbPersistence(docName(uid, id), this.doc)
    this.local = this.idb.whenSynced
    this.doc.on('update', (_u: Uint8Array, origin: unknown) => {
      if (origin === 'server' || origin === this.idb) return
      if (!this.canEdit()) return
      dirty.set(this.id, true)
      this.setStatus(navigator.onLine ? 'saving' : 'offline')
      if (!this.timer) this.timer = window.setTimeout(() => { this.timer = 0; void this.push() }, 250)
    })
  }

  private setStatus(s: Status) {
    if (this.status !== s) { this.status = s; this.onstatus() }
  }

  /** Live-Verbindung für eine geöffnete Notiz */
  open(chan: string) {
    this.opened = true
    this.awareness.on('update', this.onAware)
    window.addEventListener('online', this.wake)
    window.addEventListener('offline', this.sleep)
    window.addEventListener('pagehide', this.bye)
    document.addEventListener('visibilitychange', this.wake)
    this.poll = window.setInterval(() => { if (!this.joined) this.wake() }, 10000)
    if (chan) void this.join(chan)
    void this.load()
  }

  private wake = () => { if (navigator.onLine && document.visibilityState === 'visible') void this.load() }
  private sleep = () => this.setStatus('offline')
  private bye = () => { this.awareness.setLocalState(null); this.sendAware() }

  async join(chan: string) {
    if (this.dead || !chan || chan === this.chan) return
    this.chan = chan
    this.joined = false
    this.leave()
    // Offline: beim nächsten erfolgreichen Laden wird erneut verbunden
    try { await this.ready() } catch { if (this.chan === chan) this.chan = ''; return }
    const topics = [`note:${this.id}:${chan}`, `live:${this.id}:${chan}`]
    await Promise.all(topics.map(t => closing.get(t)))
    await supa.realtime.setAuth().catch(() => {})
    if (this.dead || this.chan !== chan) return
    const note = supa.channel(topics[0], { config: { private: true } })
      .on('broadcast', { event: 'update' }, m => this.receive(m.payload as { client: string; data?: string }))
    const live = supa.channel(topics[1], { config: { private: true } })
      .on('broadcast', { event: 'a' }, m => {
        try { applyAwarenessUpdate(this.awareness, fromB64(m.payload.d), 'remote') } catch { /* unlesbar: ignorieren */ }
      })
      .on('broadcast', { event: 'q' }, () => this.sendAware())
    this.channels = [note, live]
    note.subscribe(s => {
      this.joined = s === 'SUBSCRIBED'
      if (this.joined) void this.load()
      else if (s === 'CHANNEL_ERROR') void this.load()
    })
    live.subscribe(s => {
      if (s !== 'SUBSCRIBED') return
      this.sendAware()
      void live.send({ type: 'broadcast', event: 'q', payload: {} })
    })
  }

  private leave() {
    for (const c of this.channels) {
      const t = c.topic.replace(/^realtime:/, '')
      const p = supa.removeChannel(c).finally(() => { if (closing.get(t) === p) closing.delete(t) })
      closing.set(t, p)
    }
    this.channels = []
  }

  private receive(m: { client: string; data?: string }) {
    if (m.client === CLIENT) return
    if (!m.data) return void this.load()
    const u = fromB64(m.data)
    Y.applyUpdate(this.server, u)
    Y.applyUpdate(this.doc, u, 'server')
    this.scheduleFix()
  }

  /** Holt den ganzen Stand vom Server und lädt danach hoch, was dort fehlt. */
  async load(): Promise<void> {
    try {
      await this.local
      await this.ready()
      const r = await call<{ chan: string; updates: { id: number; data: string }[] }>('load_note', { p_id: this.id })
      if (this.dead) return
      const all = r.updates.map(u => fromB64(u.data))
      if (all.length) {
        const merged = Y.mergeUpdates(all)
        Y.applyUpdate(this.server, merged)
        Y.applyUpdate(this.doc, merged, 'server')
        if (all.length >= COMPACT_AT && this.canEdit()) {
          const clean = new Y.Doc()
          Y.applyUpdate(clean, merged)
          call('compact_note', { p_id: this.id, p_ids: r.updates.map(u => u.id), p_data: toB64(Y.encodeStateAsUpdate(clean)) })
            .catch(() => {}) // Jemand anderes war schneller
        }
      }
      this.loaded = true
      if (this.opened && r.chan !== this.chan) void this.join(r.chan)
      await this.push()
    } catch (e) {
      this.failed(e)
    }
  }

  private failed(e: unknown) {
    if (this.dead) return
    if (e instanceof CallError && e.final) return dirty.set(this.id, false) // kein Zugriff mehr
    this.setStatus('offline')
    clearTimeout(this.retry)
    this.retry = window.setTimeout(() => void this.load(), 4000)
  }

  async push(): Promise<void> {
    if (this.busy) { this.again = true; return }
    if (!this.loaded) return
    this.busy = true
    try {
      while (this.canEdit() && !Y.equalSnapshots(Y.snapshot(this.doc), Y.snapshot(this.server))) {
        this.again = false
        this.setStatus('saving')
        const diff = Y.encodeStateAsUpdate(this.doc, Y.encodeStateVector(this.server))
        const { title, body } = textOf(this.doc)
        await call('push_update', { p_id: this.id, p_data: toB64(diff), p_title: title, p_body: body, p_client: CLIENT })
        this.known = title + '\n' + body
        Y.applyUpdate(this.server, diff)
      }
      dirty.set(this.id, false)
      this.setStatus('saved')
    } catch (e) {
      this.failed(e)
    } finally {
      this.busy = false
    }
    if (this.again) { this.again = false; await this.push() }
  }

  // Schreiben zwei Personen gleichzeitig, kennt keine beim Hochladen den ganzen
  // Text. Sobald Ruhe ist, wird der Suchtext deshalb nachgezogen.
  private scheduleFix() {
    clearTimeout(this.fix)
    this.fix = window.setTimeout(() => {
      const { title, body } = textOf(this.doc)
      if (!this.canEdit() || this.known === title + '\n' + body) return
      this.known = title + '\n' + body
      call('fix_text', { p_id: this.id, p_title: title, p_body: body }).catch(() => {})
    }, 2500)
  }

  private onAware = (c: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
    if (origin === 'remote') return
    if (![...c.added, ...c.updated, ...c.removed].includes(this.doc.clientID)) return
    if (!this.awareTimer) this.awareTimer = window.setTimeout(() => { this.awareTimer = 0; this.sendAware() }, 120)
  }
  private sendAware() {
    const live = this.channels[1]
    if (!live || live.state !== 'joined') return
    void live.send({ type: 'broadcast', event: 'a', payload: { d: toB64(encodeAwarenessUpdate(this.awareness, [this.doc.clientID])) } })
  }

  async close() {
    if (this.dead) return
    window.removeEventListener('online', this.wake)
    window.removeEventListener('offline', this.sleep)
    window.removeEventListener('pagehide', this.bye)
    document.removeEventListener('visibilitychange', this.wake)
    clearInterval(this.poll)
    this.bye()
    clearTimeout(this.timer)
    await this.push() // Letzte Tastenanschläge noch hochladen
    this.dead = true
    clearTimeout(this.retry); clearTimeout(this.fix); clearTimeout(this.awareTimer)
    this.leave()
    removeAwarenessStates(this.awareness, [...this.awareness.getStates().keys()], 'close')
    this.awareness.destroy()
    await this.idb.destroy()
  }
}

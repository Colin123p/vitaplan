import { useEffect, useRef, useState } from 'preact/hooks'
import type { Editor } from '@tiptap/core'
import * as Y from 'yjs'
import {
  Archive, ArrowDown, ArrowUp, ArrowLeft, Bold, CloudOff, Ellipsis, FolderInput, Heading1, Heading2, Italic, Link2, List, ListChecks,
  ListOrdered, Redo2, Star, StarOff, Strikethrough, Trash2, Type, Underline, Undo2, UserPlus, ArchiveRestore,
} from 'lucide-preact'
import { S, act, closeNote, openNote, setText, toast, useStore, type Note } from './store'
import { call } from './supa'
import { createEditor, countDone, moveLine } from './editor'
import { textOf, fromB64 } from './text'
import type { NoteSync } from './sync'
import { Share } from './share'
import { Avatar } from './people'
import { Menu, Prompt, Sheet, go, type Item } from './ui'

/** In dieser Sitzung neu angelegt: bleibt die Notiz leer, wird sie wieder verworfen. */
const brandNew = new Set<string>()
export function newNote(folder: string | null = null) {
  const id = crypto.randomUUID()
  brandNew.add(id)
  act('create_note', { p_id: id, p_folder: folder })
  go('/n/' + id)
}

export function noteItems(n: Note, extra: { folder: () => void }): Item[] {
  if (n.deleted) return [
    { label: 'Wiederherstellen', icon: ArchiveRestore, run: () => act('trash_note', { p_id: n.id, p_trashed: false }) },
  ]
  return [
    { label: n.favorite ? 'Aus Favoriten entfernen' : 'Zu Favoriten', icon: n.favorite ? StarOff : Star, run: () => act('set_note_state', { p_id: n.id, p_favorite: !n.favorite }) },
    { label: 'In Ordner verschieben', icon: FolderInput, run: extra.folder },
    { label: n.archived ? 'Aus dem Archiv holen' : 'Archivieren', icon: n.archived ? ArchiveRestore : Archive, run: () => {
      act('set_note_state', { p_id: n.id, p_archived: !n.archived })
      if (!n.archived) { if (location.hash.endsWith(n.id)) go('/'); toast('Archiviert', 'Rückgängig', () => act('set_note_state', { p_id: n.id, p_archived: false })) }
    } },
    ...(n.role === 'owner' ? [{ label: 'Löschen', icon: Trash2, danger: true, run: () => {
      if (location.hash.endsWith(n.id)) go('/')
      act('trash_note', { p_id: n.id, p_trashed: true })
      toast('In den Papierkorb gelegt', 'Rückgängig', () => act('trash_note', { p_id: n.id, p_trashed: false }))
    } }] : []),
  ]
}

export function FolderPick({ note, close }: { note: Note; close: () => void }) {
  const [create, setCreate] = useState(false)
  const pick = (f: string | null) => { act('set_note_folder', { p_id: note.id, p_folder: f }); close() }
  if (create) return <Prompt title="Neuer Ordner" label="Name" yes="Erstellen" close={close} run={name => {
    const id = crypto.randomUUID()
    act('save_folder', { p_id: id, p_name: name }); pick(id)
  }} />
  return (
    <Sheet title="Ordner" close={close}>
      <div class="rows">
        {[{ id: null, name: 'Kein Ordner' }, ...S.data.folders].map(f => (
          <button key={f.id ?? ''} class="row" aria-current={note.folder === f.id} onClick={() => pick(f.id)}><span>{f.name}</span></button>
        ))}
        <button class="row" onClick={() => setCreate(true)}><FolderInput /><span>Neuer Ordner</span></button>
      </div>
    </Sheet>
  )
}

export function NoteView({ id }: { id: string }) {
  useStore()
  const note = S.data.notes.find(n => n.id === id && !n.deleted)
  const had = useRef(false)
  if (note) had.current = true
  const missing = !note && S.fresh
  useEffect(() => {
    if (!missing) return
    if (had.current && location.hash.endsWith(id)) toast('Diese Notiz ist für dich nicht mehr verfügbar.')
    if (location.hash.endsWith(id)) go('/')
  }, [missing])
  if (!note) return <div class="blank" />
  return <Open key={id} note={note} />
}

function Open({ note }: { note: Note }) {
  const host = useRef<HTMLDivElement>(null)
  const [sync, setSync] = useState<NoteSync | null>(null)
  const [ed, setEd] = useState<Editor | null>(null)
  const [, tick] = useState(0)
  const [sheet, setSheet] = useState<'' | 'share' | 'menu' | 'folder' | 'link'>('')
  const [hide, setHide] = useState(localStorage.getItem('noto-hide-' + note.id) === '1')
  const editable = note.role !== 'view'

  useEffect(() => {
    const id = note.id
    const s = openNote(id)
    const again = () => tick(n => n + 1)
    let e: Editor | null = null, gone = false, typing = 0
    s.onstatus = again
    s.awareness.on('change', again)
    act('set_note_state', { p_id: id, p_opened: true })
    s.awareness.setLocalStateField('user', { ...S.data.me })
    void s.local.then(() => {
      if (gone) return
      e = createEditor({ element: host.current!, doc: s.doc, editable, who: () => S.data.me, awareness: s.awareness })
      e.on('transaction', again)
      setEd(e)
      if (brandNew.has(id)) e.commands.focus('start')
    })
    s.doc.on('update', (_u: Uint8Array, origin: unknown) => {
      if (origin === 'server' || !e) return
      const t = textOf(s.doc)
      setText(id, t.title, t.body)
      clearTimeout(typing)
      if (!s.awareness.getLocalState()?.typing) s.awareness.setLocalStateField('typing', true)
      typing = window.setTimeout(() => { if (!gone) s.awareness.setLocalStateField('typing', false) }, 2000)
    })
    setSync(s)
    return () => {
      gone = true
      clearTimeout(typing)
      s.onstatus = () => {}
      s.awareness.off('change', again)
      const now = S.data.notes.find(n => n.id === id)
      const t = textOf(s.doc)
      const empty = brandNew.has(id) && e && !t.title && now && now.people.length === 1 && !now.linked
      brandNew.delete(id)
      e?.destroy()
      void closeNote(s)
      if (empty) { act('trash_note', { p_id: id, p_trashed: true }); act('purge_note', { p_id: id }) }
      else if (now && !now.deleted) act('set_note_state', { p_id: id, p_opened: true })
    }
  }, [])
  useEffect(() => { if (ed && ed.isEditable !== editable) ed.setEditable(editable) }, [ed, editable])
  useEffect(() => { if (sync && note.chan) void sync.join(note.chan) }, [sync, note.chan])

  const online = new Set<string>(), typing = new Set<string>()
  if (sync) for (const [cid, s] of sync.awareness.getStates()) {
    const uid = s.user?.id
    if (!uid || cid === sync.doc.clientID) continue
    online.add(uid)
    if (s.typing && uid !== S.uid) typing.add(uid)
  }
  const others = note.people.filter(p => p.id !== S.uid)
  const writers = others.filter(p => typing.has(p.id)).map(p => p.name)
  const done = ed ? countDone(ed) : 0
  const last = note.people.find(p => p.id === note.editor)
  const status = writers.length ? `${writers.join(' und ')} ${writers.length > 1 ? 'schreiben' : 'schreibt'} …`
    : sync?.status === 'offline' ? 'Offline, wird später synchronisiert'
    : !editable ? 'Nur ansehen'
    : sync?.status === 'saving' ? 'Speichert …'
    : last && last.id !== S.uid ? `Zuletzt ${last.name}` : sync?.status === 'saved' ? 'Gespeichert' : ''

  return (
    <article class="note">
      <header class="bar">
        <button class="icon back" aria-label="Zurück" onClick={() => go('/')}><ArrowLeft /></button>
        <span class={'status' + (writers.length ? ' live' : '')} role="status">{sync?.status === 'offline' && <CloudOff />}{status}</span>
        {others.length > 0 && <button class="faces" aria-label="Teilnehmer" onClick={() => setSheet('share')}>
          {others.slice(0, 3).map(p => <Avatar key={p.id} p={p} size={28} online={online.has(p.id)} />)}
          {others.length > 3 && <span class="avatar more" style={{ width: '28px', height: '28px', fontSize: '11px' }}>+{others.length - 3}</span>}
        </button>}
        <button class="share" aria-label="Teilen" onClick={() => setSheet('share')}><UserPlus /><span>Teilen</span></button>
        <button class="icon" aria-label="Mehr" onClick={() => setSheet('menu')}><Ellipsis /></button>
      </header>
      <div class="paper" onClick={e => { if (e.target === e.currentTarget && editable) ed?.commands.focus('end') }}>
        <div ref={host} class={'ink' + (hide ? ' hide-done' : '')} />
        {done > 0 && <button class="chip done" onClick={() => {
          localStorage.setItem('noto-hide-' + note.id, hide ? '' : '1'); setHide(!hide)
        }}>{done} erledigt, {hide ? 'einblenden' : 'ausblenden'}</button>}
      </div>
      {editable && ed && <Tools ed={ed} link={() => setSheet('link')} />}
      {sheet === 'share' && <Share note={note} online={new Set([...online, S.uid])} close={() => setSheet('')} />}
      {sheet === 'menu' && <Menu title={note.title || 'Neue Notiz'} close={() => setSheet('')}
        items={noteItems(note, { folder: () => setTimeout(() => setSheet('folder')) })} />}
      {sheet === 'folder' && <FolderPick note={note} close={() => setSheet('')} />}
      {sheet === 'link' && ed && <Prompt title="Link einfügen" label="Adresse" type="url" placeholder="beispiel.de" yes="Einfügen"
        value={ed.getAttributes('link').href || ''} close={() => setSheet('')} run={v => {
          const href = /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : 'https://' + v
          if (!/^(https?|mailto|tel):/i.test(href)) return toast('Diese Adresse wird nicht unterstützt.')
          if (ed.state.selection.empty && !ed.isActive('link')) ed.chain().focus().insertContent([{ type: 'text', text: v, marks: [{ type: 'link', attrs: { href } }] }, { type: 'text', text: ' ' }]).run()
          else ed.chain().focus().extendMarkRange('link').setLink({ href }).run()
        }} />}
    </article>
  )
}

function Tools({ ed, link }: { ed: Editor; link: () => void }) {
  const [more, setMore] = useState(false)
  const B = ({ label, icon: I, on, run, off }: { label: string; icon: any; on?: boolean; run: () => void; off?: boolean }) => (
    <button class="icon" aria-label={label} title={label} aria-pressed={on} disabled={off} onMouseDown={e => e.preventDefault()} onClick={run}><I /></button>
  )
  const c = () => ed.chain().focus()
  return (
    <div class="tools" role="toolbar" aria-label="Formatieren">
      {more && <div class="line">
        <B label="Überschrift" icon={Heading1} on={ed.isActive('heading', { level: 1 })} run={() => c().toggleHeading({ level: 1 }).run()} />
        <B label="Zwischenüberschrift" icon={Heading2} on={ed.isActive('heading', { level: 2 })} run={() => c().toggleHeading({ level: 2 }).run()} />
        <B label="Fett" icon={Bold} on={ed.isActive('bold')} run={() => c().toggleBold().run()} />
        <B label="Kursiv" icon={Italic} on={ed.isActive('italic')} run={() => c().toggleItalic().run()} />
        <B label="Unterstrichen" icon={Underline} on={ed.isActive('underline')} run={() => c().toggleUnderline().run()} />
        <B label="Durchgestrichen" icon={Strikethrough} on={ed.isActive('strike')} run={() => c().toggleStrike().run()} />
        <B label="Link" icon={Link2} on={ed.isActive('link')} run={link} />
      </div>}
      <div class="line">
        <B label="Checkliste" icon={ListChecks} on={ed.isActive('taskList')} run={() => c().toggleTaskList().run()} />
        <B label="Aufzählung" icon={List} on={ed.isActive('bulletList')} run={() => c().toggleBulletList().run()} />
        <B label="Nummerierte Liste" icon={ListOrdered} on={ed.isActive('orderedList')} run={() => c().toggleOrderedList().run()} />
        <B label="Textformat" icon={Type} on={more} run={() => setMore(!more)} />
        <i />
        <B label="Zeile nach oben" icon={ArrowUp} run={() => moveLine(ed, -1)} />
        <B label="Zeile nach unten" icon={ArrowDown} run={() => moveLine(ed, 1)} />
        <B label="Rückgängig" icon={Undo2} off={!ed.can().undo()} run={() => c().undo().run()} />
        <B label="Wiederholen" icon={Redo2} off={!ed.can().redo()} run={() => c().redo().run()} />
      </div>
    </div>
  )
}

/** Geteilte Notiz ohne Anmeldung ansehen. */
export function Peek({ token, join }: { token: string; join: (role: 'view' | 'edit') => void }) {
  const host = useRef<HTMLDivElement>(null)
  const [info, setInfo] = useState<{ owner: string; role: 'view' | 'edit' } | null | undefined>()
  const [offline, setOffline] = useState(false)
  useEffect(() => {
    const doc = new Y.Doc()
    let ed: Editor | null = null, dead = false, timer = 0
    const pull = async () => {
      if (document.visibilityState === 'visible') try {
        const r = await call<{ owner: string; role: 'view' | 'edit'; updates: string[] } | null>('peek_note', { p_token: token })
        if (dead) return
        setOffline(false)
        setInfo(r)
        if (!r) return ed?.destroy()
        if (r.updates.length) Y.applyUpdate(doc, Y.mergeUpdates(r.updates.map(fromB64)))
        ed ??= createEditor({ element: host.current!, doc, editable: false, who: () => null })
      } catch { if (!dead) setOffline(true) }
      if (!dead) timer = window.setTimeout(pull, 3000)
    }
    void pull()
    return () => { dead = true; clearTimeout(timer); ed?.destroy() }
  }, [token])
  if (info === null) return (
    <main class="empty full"><h1>Dieser Link gilt nicht mehr</h1><p class="muted">Bitte die Person, die ihn geschickt hat, um einen neuen.</p>
      <button class="btn" onClick={() => go('/')}>Zu Noto</button></main>
  )
  return (
    <article class="note peek">
      <header class="bar"><span class="status">{offline ? 'Keine Verbindung, neuer Versuch läuft' : info ? `${info.owner} teilt diese Notiz mit dir` : 'Wird geladen …'}</span></header>
      <div class="paper"><div ref={host} class="ink" /></div>
      {info && <div class="cta"><button class="btn" onClick={() => join(info.role)}>{info.role === 'edit' ? 'Mitschreiben' : 'In meinen Notizen speichern'}</button></div>}
    </article>
  )
}

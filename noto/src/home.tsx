import { useMemo, useState } from 'preact/hooks'
import { Archive, ChevronRight, Ellipsis, FolderPlus, LayoutGrid, Link2, List, NotebookText, Pencil, Plus, Search, Settings as Cog, Star, Trash2, Users, X, ArrowLeft } from 'lucide-preact'
import { S, act, useStore, toast, type Note, type Folder } from './store'
import { Avatar, Stack } from './people'
import { Ask, Menu, Prompt, go, when, type Item } from './ui'
import { FolderPick, newNote, noteItems } from './note'
import { Settings } from './settings'

const byDate = (a: Note, b: Note) => b.updated.localeCompare(a.updated)
const live = (n: Note) => !n.deleted && !n.archived
const isShared = (n: Note) => n.people.length > 1 || n.linked
const line = (n: Note) => n.body.split('\n').filter(Boolean).slice(0, 4).join(' · ')

function Entry({ n, open, menu, active }: { n: Note; open: () => void; menu: () => void; active: boolean }) {
  const others = n.people.filter(p => p.id !== S.uid)
  const editor = n.people.find(p => p.id === n.editor)
  const unread = !active && editor && editor.id !== S.uid && n.updated > (n.opened ?? '')
  return (
    <li class={'entry' + (active ? ' active' : '')} onContextMenu={e => { e.preventDefault(); menu() }}>
      <button class="hit" onClick={open} aria-current={active}>
        <b>{unread && <i class="dot" aria-label="Neu" />}{n.title || 'Neue Notiz'}</b>
        <span class="pre">{line(n) || 'Kein weiterer Text'}</span>
        <span class="meta">{n.favorite && <Star class="fav" aria-label="Favorit" />}
          <span>{when(n.updated)}{others.length > 0 && editor && `, ${editor.id === S.uid ? 'du' : editor.name}`}</span>
          {others.length > 0 && <Stack people={others} />}</span>
      </button>
      <button class="icon dots" aria-label={'Aktionen für ' + (n.title || 'Neue Notiz')} onClick={menu}><Ellipsis /></button>
    </li>
  )
}

export function Home({ route, noteId }: { route: string; noteId?: string }) {
  useStore()
  const [q, setQ] = useState('')
  const [folder, setFolder] = useState<string | null>(null)
  const [grid, setGrid] = useState(localStorage.getItem('noto-grid') === '1')
  const [menu, setMenu] = useState<Note | null>(null)
  const [move, setMove] = useState<Note | null>(null)
  const [purge, setPurge] = useState<Note | null>(null)
  const [dlg, setDlg] = useState<'' | 'folder' | 'paste'>('')
  const [fEdit, setFEdit] = useState<{ f: Folder; mode: 'menu' | 'name' | 'delete' } | null>(null)

  const notes = useMemo(() => [...S.data.notes].sort(byDate), [S.data])
  const all = notes.filter(live)
  const current = S.data.folders.find(f => f.id === folder)

  const list = (items: Note[], cls = '') => (
    <ul class={'entries' + (grid ? ' grid' : '') + cls}>
      {items.map(n => <Entry key={n.id} n={n} active={n.id === noteId} menu={() => setMenu(n)}
        open={() => (n.deleted ? setMenu(n) : go('/n/' + n.id))} />)}
    </ul>
  )
  const section = (title: string, items: Note[]) => items.length > 0 && <section key={title}><h2>{title}</h2>{list(items)}</section>
  const empty = (title: string, text: string) => <div class="empty"><h2>{title}</h2><p class="muted">{text}</p></div>

  let body
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  if (route === '/settings') body = <Settings />
  else if (words.length) {
    const hits = notes.filter(n => !n.deleted && words.every(w =>
      (n.title + '\n' + n.body + '\n' + n.people.map(p => p.name).join('\n')).toLowerCase().includes(w)))
    body = hits.length ? section(hits.length === 1 ? '1 Treffer' : `${hits.length} Treffer`, hits) : empty('Nichts gefunden', 'Gesucht wird in Titeln, Texten, Listenpunkten und Namen.')
  } else if (route === '/shared') {
    const withMe = all.filter(n => n.role !== 'owner'), byMe = all.filter(n => n.role === 'owner' && isShared(n))
    body = <>
      {withMe.length + byMe.length === 0 && empty('Noch nichts geteilt', 'Öffne eine Notiz und tippe auf „Teilen“. Der Link funktioniert auf jedem Gerät.')}
      {section('Geteilt mit mir', withMe)}{section('Meine geteilten Notizen', byMe)}
      <button class="row lone" onClick={() => setDlg('paste')}><Link2 /><span>Einladungslink einfügen</span><ChevronRight /></button>
    </>
  } else if (route === '/favorites') {
    const f = all.filter(n => n.favorite)
    body = f.length ? list(f) : empty('Noch keine Favoriten', 'Über die drei Punkte einer Notiz fügst du sie hier hinzu.')
  } else if (route === '/archive') {
    const a = notes.filter(n => !n.deleted && n.archived)
    body = a.length ? list(a) : empty('Archiv ist leer', 'Archivierte Notizen sind hier und über die Suche zu finden.')
  } else if (route === '/trash') {
    const t = notes.filter(n => n.deleted)
    body = t.length ? list(t) : empty('Papierkorb ist leer', 'Gelöschte Notizen bleiben hier, bis du sie endgültig löschst.')
  } else if (current) {
    const f = all.filter(n => n.folder === current.id)
    body = <section><h2>{current.name}<button class="icon" aria-label="Ordner bearbeiten" onClick={() => setFEdit({ f: current, mode: 'menu' })}><Ellipsis /></button></h2>
      {f.length ? list(f) : empty('Ordner ist leer', 'Neue Notizen landen direkt hier, solange der Ordner gewählt ist.')}</section>
  } else {
    const recent = all.filter(n => n.opened).sort((a, b) => b.opened!.localeCompare(a.opened!)).slice(0, 6)
    body = all.length === 0
      ? (S.fresh || !navigator.onLine) && empty('Deine erste Notiz', 'Tippe auf das Plus und schreib los. Gespeichert wird von selbst.')
      : <>
        {all.length > 4 && <section class="recent"><h2>Zuletzt verwendet</h2><ul>
          {recent.map(n => <li key={n.id}><button onClick={() => go('/n/' + n.id)}><b>{n.title || 'Neue Notiz'}</b><span>{line(n)}</span><small>{when(n.opened!)}</small></button></li>)}
        </ul></section>}
        {section('Meine Notizen', all.filter(n => n.role === 'owner' && !isShared(n)))}
        {section('Geteilt mit mir', all.filter(n => n.role !== 'owner'))}
        {section('Meine geteilten Notizen', all.filter(n => n.role === 'owner' && isShared(n)))}
      </>
  }

  const sub = route === '/archive' || route === '/trash'
  const heading = { '/shared': 'Geteilt', '/favorites': 'Favoriten', '/settings': 'Einstellungen', '/archive': 'Archiv', '/trash': 'Papierkorb' }[route]
    ?? 'Hallo' + (S.data.me.name ? ' ' + S.data.me.name.split(' ')[0] : '')
  const items: Item[] = menu ? menu.deleted
    ? [...noteItems(menu, { folder: () => {} }), { label: 'Endgültig löschen', icon: Trash2, danger: true, run: () => setPurge(menu) }]
    : noteItems(menu, { folder: () => setMove(menu) }) : []

  return (
    <div class="home">
      <main class="scroll">
        <header class="top">
          {sub && <button class="icon back always" aria-label="Zurück" onClick={() => go('/')}><ArrowLeft /></button>}
          <h1>{heading}</h1>
          {route !== '/settings' && <button class="icon" aria-label={grid ? 'Als Liste zeigen' : 'Als Karten zeigen'} onClick={() => {
            localStorage.setItem('noto-grid', grid ? '' : '1'); setGrid(!grid)
          }}>{grid ? <List /> : <LayoutGrid />}</button>}
          {route !== '/settings' && <button class="face" aria-label="Mein Konto" onClick={() => go('/settings')}><Avatar p={S.data.me} size={34} /></button>}
        </header>
        {route !== '/settings' && !sub && <label class="search"><Search />
          <input type="search" placeholder="Notizen durchsuchen" aria-label="Notizen durchsuchen" value={q} onInput={e => setQ(e.currentTarget.value)} />
          {q && <button aria-label="Suche leeren" onClick={() => setQ('')}><X /></button>}</label>}
        {route === '/' && !words.length && (all.length > 0 || S.data.folders.length > 0) && <nav class="chips" aria-label="Ordner">
          <button class="chip" aria-pressed={!current} onClick={() => setFolder(null)}>Alle</button>
          {S.data.folders.map(f => <button key={f.id} class="chip" aria-pressed={f.id === folder} onClick={() => setFolder(f.id)}>{f.name}</button>)}
          <button class="chip" aria-label="Neuer Ordner" onClick={() => setDlg('folder')}><FolderPlus />{S.data.folders.length === 0 && 'Ordner'}</button>
        </nav>}
        {body}
        {route === '/' && !words.length && !current && <div class="rows foot">
          <button class="row" onClick={() => go('/archive')}><Archive /><span>Archiv</span><ChevronRight /></button>
          <button class="row" onClick={() => go('/trash')}><Trash2 /><span>Papierkorb</span><ChevronRight /></button>
        </div>}
      </main>
      {route !== '/settings' && <button class="fab" aria-label="Neue Notiz" onClick={() => newNote(route === '/' ? folder : null)}><Plus /></button>}
      <nav class="tabs" aria-label="Bereiche">
        {([['/', 'Notizen', NotebookText], ['/shared', 'Geteilt', Users], ['/favorites', 'Favoriten', Star], ['/settings', 'Einstellungen', Cog]] as const).map(([r, l, I]) => (
          <button key={r} aria-current={route === r || (r === '/' && sub) ? 'page' : undefined} onClick={() => { setQ(''); go(r) }}><I /><span>{l}</span></button>
        ))}
      </nav>
      {menu && <Menu title={menu.title || 'Neue Notiz'} items={items} close={() => setMenu(null)} />}
      {move && <FolderPick note={move} close={() => setMove(null)} />}
      {purge && <Ask title="Endgültig löschen?" text="Die Notiz verschwindet für alle Teilnehmer und lässt sich nicht wiederherstellen." yes="Löschen" close={() => setPurge(null)} run={() => act('purge_note', { p_id: purge.id })} />}
      {dlg === 'folder' && <Prompt title="Neuer Ordner" label="Name" yes="Erstellen" close={() => setDlg('')} run={name => {
        const id = crypto.randomUUID(); act('save_folder', { p_id: id, p_name: name }); setFolder(id)
      }} />}
      {dlg === 'paste' && <Prompt title="Einladung öffnen" label="Link" type="url" yes="Öffnen" close={() => setDlg('')} run={v => {
        const t = v.match(/#\/s\/([0-9a-f]{64})/)
        t ? go('/s/' + t[1]) : toast('Das ist kein gültiger Einladungslink.')
      }} />}
      {fEdit?.mode === 'menu' && <Menu title={fEdit.f.name} close={() => setFEdit(f => (f?.mode === 'menu' ? null : f))} items={[
        { label: 'Umbenennen', icon: Pencil, run: () => setTimeout(() => setFEdit({ f: fEdit.f, mode: 'name' })) },
        { label: 'Ordner löschen', icon: Trash2, danger: true, run: () => setTimeout(() => setFEdit({ f: fEdit.f, mode: 'delete' })) },
      ]} />}
      {fEdit?.mode === 'name' && <Prompt title="Ordner umbenennen" label="Name" value={fEdit.f.name} yes="Speichern" close={() => setFEdit(null)} run={name => act('save_folder', { p_id: fEdit.f.id, p_name: name })} />}
      {fEdit?.mode === 'delete' && <Ask title="Ordner löschen?" text="Die Notizen darin bleiben erhalten." yes="Löschen" close={() => setFEdit(null)} run={() => { act('delete_folder', { p_id: fEdit.f.id }); setFolder(null) }} />}
    </div>
  )
}

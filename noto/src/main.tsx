import '@fontsource-variable/figtree'
import './style.css'
import { render } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { S, boot, clearToast, flush, refresh, useStore } from './store'
import { call, configured, CallError } from './supa'
import { Auth } from './auth'
import { Home } from './home'
import { NoteView, Peek } from './note'
import { paintTheme } from './settings'
import { go, useRoute } from './ui'
import { NotebookText } from 'lucide-preact'

function App() {
  useStore()
  const route = useRoute()
  const [joinAs, setJoinAs] = useState<'view' | 'edit' | null>(null)
  const token = route.match(/^\/s\/([\w-]+)/)?.[1]
  const noteId = route.match(/^\/n\/([\w-]+)/)?.[1]
  const [from, setFrom] = useState('/')
  useEffect(() => { if (!token && !noteId) setFrom(route) }, [route])
  useEffect(() => { if (!token) setJoinAs(null) }, [token])

  let page
  if (!configured) page = <main class="empty full"><h1>Noto ist noch nicht verbunden</h1><p class="muted">Es fehlt die Adresse der Datenbank. Die Anleitung steht in der README.</p></main>
  else if (S.phase === 'start') page = <div class="blank" />
  else if (S.phase === 'out') page = token && !joinAs ? <Peek key={token} token={token} join={setJoinAs} />
    : <Auth key={token ?? ''} invite={joinAs ?? undefined} back={token ? () => setJoinAs(null) : undefined} />
  else if (token) page = <Join key={token} token={token} />
  else page = (
    <div class={'panes' + (noteId ? ' has-note' : '')}>
      <Home route={noteId ? from : route} noteId={noteId} />
      <div class="side">{noteId ? <NoteView key={noteId} id={noteId} /> : <div class="blank hint-pane"><NotebookText /><p>Wähle eine Notiz aus oder lege eine neue an.</p></div>}</div>
    </div>
  )
  return <>{page}{S.toast && <div class="toast" role="status"><span>{S.toast.text}</span>{S.toast.action && <button onClick={() => { S.toast?.run?.(); clearToast() }}>{S.toast.action}</button>}</div>}</>
}

function Join({ token }: { token: string }) {
  const [state, setState] = useState<'' | 'bad' | 'offline'>('')
  const run = async () => {
    setState('')
    try {
      await flush()
      const id = await call<string | null>('join_note', { p_token: token })
      if (!id) return setState('bad')
      await refresh()
      location.replace('#/n/' + id)
    } catch (e) { setState(e instanceof CallError && e.final ? 'bad' : 'offline') }
  }
  useEffect(() => { void run() }, [])
  if (!state) return <div class="blank" />
  return <main class="empty full"><h1>{state === 'bad' ? 'Dieser Link gilt nicht mehr' : 'Keine Verbindung'}</h1>
    <p class="muted">{state === 'bad' ? 'Bitte die Person, die ihn geschickt hat, um einen neuen.' : 'Zum Öffnen der Einladung brauchst du Internet.'}</p>
    <button class="btn" onClick={() => (state === 'bad' ? go('/') : void run())}>{state === 'bad' ? 'Zu meinen Notizen' : 'Erneut versuchen'}</button></main>
}

// Die App füllt genau den sichtbaren Bereich, damit die Werkzeugleiste über der Tastatur bleibt.
const vv = window.visualViewport
const fit = () => {
  if (!vv || vv.scale > 1.01) return
  document.documentElement.style.setProperty('--h', vv.height + 'px')
  document.documentElement.classList.toggle('keys', window.screen.height - vv.height > 320 && navigator.maxTouchPoints > 0)
  if (vv.offsetTop) window.scrollTo(0, 0)
}
vv?.addEventListener('resize', fit)
vv?.addEventListener('scroll', fit)
fit()
paintTheme()
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paintTheme)
render(<App />, document.getElementById('app')!)
void boot()
void navigator.storage?.persist?.()

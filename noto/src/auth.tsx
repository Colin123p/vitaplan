import { useState } from 'preact/hooks'
import { ArrowLeft } from 'lucide-preact'
import { supa } from './supa'
import { S, finishHold } from './store'

type Mode = 'signup' | 'login' | 'code' | 'forgot' | 'reset' | 'guest'

export function errorText(e: { message: string; code?: string; status?: number }) {
  const c = e.code || ''
  if (c === 'invalid_credentials') return 'E-Mail oder Passwort stimmt nicht.'
  if (c === 'otp_expired') return 'Der Code ist falsch oder abgelaufen.'
  if (c === 'weak_password') return 'Das Passwort braucht mindestens 8 Zeichen.'
  if (c === 'same_password') return 'Das ist dein bisheriges Passwort. Wähle ein neues.'
  if (c === 'user_already_exists' || c === 'email_exists') return 'Für diese E-Mail gibt es schon ein Konto.'
  if (c.startsWith('over_')) return 'Zu viele Versuche. Warte kurz und probiere es noch einmal.'
  if (c === 'validation_failed' || c === 'email_address_invalid') return 'Prüfe die E-Mail-Adresse.'
  if (!e.status || e.status >= 500) return 'Keine Verbindung. Prüfe dein Internet und versuche es noch einmal.'
  return 'Das hat nicht geklappt: ' + e.message
}

export function Auth({ invite, back }: { invite?: 'view' | 'edit'; back?: () => void }) {
  const [mode, setMode] = useState<Mode>(invite === 'edit' ? 'guest' : 'signup')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [pass, setPass] = useState('')
  const [code, setCode] = useState('')
  const [kind, setKind] = useState<'signup' | 'recovery'>('signup')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const to = (m: Mode) => { setMode(m); setError(''); setCode('') }

  async function submit(e: Event) {
    e.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    try {
      if (mode === 'guest') {
        const r = await supa.auth.signInAnonymously({ options: { data: { name: name.trim() } } })
        if (r.error) throw r.error
      } else if (mode === 'signup') {
        const r = await supa.auth.signUp({ email, password: pass, options: { data: { name: name.trim() } } })
        if (r.error) throw r.error
        if (r.data.user?.identities?.length === 0) throw { code: 'email_exists', message: '' }
        if (!r.data.session) { setKind('signup'); to('code') }
      } else if (mode === 'login') {
        const r = await supa.auth.signInWithPassword({ email, password: pass })
        if (r.error?.code === 'email_not_confirmed') {
          await supa.auth.resend({ type: 'signup', email })
          setKind('signup'); to('code')
        } else if (r.error) throw r.error
      } else if (mode === 'forgot') {
        const r = await supa.auth.resetPasswordForEmail(email)
        if (r.error) throw r.error
        setKind('recovery'); setPass(''); to('code')
      } else if (mode === 'code') {
        if (kind === 'recovery') S.hold = true
        const r = await supa.auth.verifyOtp({ email, token: code.trim(), type: kind })
        if (r.error) { S.hold = false; throw r.error }
        if (kind === 'recovery') to('reset')
      } else {
        const r = await supa.auth.updateUser({ password: pass })
        if (r.error) throw r.error
        await finishHold()
      }
    } catch (x) { setError(errorText(x as any)) } finally { setBusy(false) }
  }

  const title = { signup: 'Konto erstellen', login: 'Willkommen zurück', code: 'Code eingeben', forgot: 'Passwort zurücksetzen', reset: 'Neues Passwort', guest: 'Wie heißt du?' }[mode]
  const text = {
    signup: 'Damit findest du deine Notizen auf jedem Gerät wieder.', login: '',
    code: `Wir haben dir eine E-Mail an ${email} geschickt.`,
    forgot: 'Du bekommst einen Code per E-Mail.', reset: '',
    guest: 'So sehen die anderen, wer gerade mitschreibt.',
  }[mode]
  const action = { signup: 'Konto erstellen', login: 'Anmelden', code: 'Bestätigen', forgot: 'Code senden', reset: 'Passwort speichern', guest: 'Mitschreiben' }[mode]
  const onBack = mode === 'code' || mode === 'forgot' ? () => to('login') : mode === 'reset' ? undefined : back

  return (
    <main class="auth">
      {onBack && <button class="icon back" aria-label="Zurück" onClick={onBack}><ArrowLeft /></button>}
      <div class="auth-in">
        <Logo />
        <h1>{title}</h1>
        {text && <p class="muted">{text}</p>}
        <form onSubmit={submit}>
          {(mode === 'signup' || mode === 'guest') && <label class="field"><span>Name</span>
            <input value={name} autoComplete="name" required maxLength={60} onInput={e => setName(e.currentTarget.value)} /></label>}
          {['signup', 'login', 'forgot'].includes(mode) && <label class="field"><span>E-Mail</span>
            <input type="email" value={email} autoComplete="email" required onInput={e => setEmail(e.currentTarget.value.trim())} /></label>}
          {['signup', 'login', 'reset'].includes(mode) && <label class="field"><span>Passwort</span>
            <input type="password" value={pass} required minLength={mode === 'login' ? undefined : 8}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'} onInput={e => setPass(e.currentTarget.value)} />
            {mode !== 'login' && <small>Mindestens 8 Zeichen</small>}</label>}
          {mode === 'code' && <label class="field"><span>Code aus der E-Mail</span>
            <input class="code" value={code} inputMode="numeric" autoComplete="one-time-code" required maxLength={10} onInput={e => setCode(e.currentTarget.value)} /></label>}
          {error && <p class="error" role="alert">{error}</p>}
          <button class="btn" disabled={busy}>{busy ? 'Einen Moment …' : action}</button>
        </form>
        <div class="links">
          {mode === 'signup' && <button onClick={() => to('login')}>Ich habe schon ein Konto</button>}
          {mode === 'login' && <><button onClick={() => to('signup')}>Neues Konto erstellen</button><button onClick={() => to('forgot')}>Passwort vergessen</button></>}
          {mode === 'guest' && <button onClick={() => to('login')}>Lieber mit Konto anmelden</button>}
          {mode === 'code' && <button onClick={async () => {
            const r = kind === 'signup' ? await supa.auth.resend({ type: 'signup', email }) : await supa.auth.resetPasswordForEmail(email)
            setError(r.error ? errorText(r.error) : 'Neuer Code ist unterwegs.')
          }}>Code noch einmal senden</button>}
        </div>
      </div>
    </main>
  )
}

export const Logo = () => (
  <svg class="logo" viewBox="0 0 48 48" aria-hidden="true">
    <rect width="48" height="48" rx="13" fill="currentColor" />
    <path d="M14 17h20M14 25h12" stroke="var(--bg)" stroke-width="3.4" stroke-linecap="round" />
    <path d="M31 22v9" stroke="#ff7aa8" stroke-width="3.4" stroke-linecap="round" />
    <path d="M14 33h9" stroke="#6fb1ff" stroke-width="3.4" stroke-linecap="round" />
  </svg>
)

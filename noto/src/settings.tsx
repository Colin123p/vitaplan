import { useEffect, useState } from 'preact/hooks'
import { S, act, deleteAccount, logout, toast, unsynced } from './store'
import { supa } from './supa'
import { errorText } from './auth'
import { Avatar, COLORS } from './people'
import { Ask, Sheet } from './ui'

export type Theme = 'system' | 'light' | 'dark'
export const theme = () => (localStorage.getItem('noto-theme') as Theme) || 'system'
export function paintTheme() {
  const t = theme()
  const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#111214' : '#f4f5f6')
}

export function Settings() {
  const me = S.data.me
  const [name, setName] = useState(me.name)
  const [t, setT] = useState(theme())
  const [dlg, setDlg] = useState<'' | 'out' | 'delete' | 'secure'>('')
  useEffect(() => { setName(me.name) }, [me.name])
  const save = (n: string, c: number) => { if (n.trim() && (n.trim() !== me.name || c !== me.color)) act('save_profile', { p_name: n.trim(), p_color: c }) }
  return (
    <div class="settings">
      <section class="card">
        <div class="who"><Avatar p={{ ...me, name: name || me.name }} size={56} />
          <label class="field"><span>Name</span><input value={name} maxLength={60} onInput={e => setName(e.currentTarget.value)} onBlur={() => (name.trim() ? save(name, me.color) : setName(me.name))} /></label></div>
        <div class="colors" role="radiogroup" aria-label="Deine Farbe">
          {COLORS.map((c, i) => <button key={c} role="radio" aria-checked={i === me.color} aria-label={'Farbe ' + (i + 1)} style={{ background: c }} onClick={() => save(name || me.name, i)} />)}
        </div>
        <p class="hint">An deiner Farbe erkennen andere, was du schreibst und abhakst.</p>
      </section>
      <section class="card">
        <h2>Darstellung</h2>
        <div class="seg" role="radiogroup" aria-label="Darstellung">
          {([['system', 'Automatisch'], ['light', 'Hell'], ['dark', 'Dunkel']] as const).map(([v, l]) => (
            <button key={v} role="radio" aria-checked={t === v} onClick={() => { localStorage.setItem('noto-theme', v); setT(v); paintTheme() }}>{l}</button>
          ))}
        </div>
      </section>
      <section class="card">
        <h2>Konto</h2>
        {S.guest ? <><p class="hint">Du bist als Gast angemeldet. Mit einer E-Mail-Adresse behältst du deine Notizen und kannst sie auf anderen Geräten öffnen.</p>
          <button class="btn" onClick={() => setDlg('secure')}>Konto anlegen</button></> : <p class="hint">{S.email}</p>}
        <div class="rows">
          <button class="row" onClick={() => (unsynced() || S.guest ? setDlg('out') : void logout())}><span>Abmelden</span></button>
          <button class="row danger" onClick={() => setDlg('delete')}><span>Konto löschen</span></button>
        </div>
      </section>
      <section class="card">
        <h2>Datenschutz</h2>
        <p class="hint">Deine Notizen sehen nur du und die Personen, mit denen du sie teilst. Sie werden verschlüsselt übertragen und liegen auf dem Server von Noto sowie auf deinen Geräten. Ende-zu-Ende-verschlüsselt sind sie nicht. Beim Abmelden werden sie von diesem Gerät entfernt.</p>
      </section>
      {dlg === 'out' && <Ask title="Abmelden?" close={() => setDlg('')} yes="Abmelden" run={() => void logout()}
        text={S.guest ? 'Als Gast kommst du danach nicht mehr an deine Notizen. Lege vorher ein Konto an, wenn du sie behalten möchtest.' : 'Einige Änderungen sind noch nicht übertragen und gehen verloren. Verbinde dich vorher mit dem Internet, um sie zu behalten.'} />}
      {dlg === 'delete' && <Ask title="Konto löschen?" close={() => setDlg('')} yes="Endgültig löschen"
        text="Dein Konto und alle deine Notizen werden gelöscht, auch die mit anderen geteilten. Das lässt sich nicht rückgängig machen."
        run={() => deleteAccount().catch(() => toast('Das hat nicht geklappt. Prüfe deine Verbindung.'))} />}
      {dlg === 'secure' && <Secure close={() => setDlg('')} />}
    </div>
  )
}

function Secure({ close }: { close: () => void }) {
  const [step, setStep] = useState<'email' | 'code' | 'pass'>('email')
  const [email, setEmail] = useState(''), [v, setV] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  async function submit(e: Event) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      if (step === 'email') {
        const r = await supa.auth.updateUser({ email })
        if (r.error) throw r.error
        setStep(r.data.user.email === email ? 'pass' : 'code')
      } else if (step === 'code') {
        const r = await supa.auth.verifyOtp({ email, token: v.trim(), type: 'email_change' })
        if (r.error) throw r.error
        setV(''); setStep('pass')
      } else {
        const r = await supa.auth.updateUser({ password: v })
        if (r.error) throw r.error
        close(); toast('Dein Konto ist angelegt')
      }
    } catch (x) { setError(errorText(x as any)) } finally { setBusy(false) }
  }
  return (
    <Sheet title="Konto anlegen" close={close}>
      <form onSubmit={submit}>
        {step === 'email' && <label class="field"><span>E-Mail</span><input type="email" required value={email} autoComplete="email" onInput={e => setEmail(e.currentTarget.value.trim())} /></label>}
        {step === 'code' && <label class="field"><span>Code aus der E-Mail</span><input class="code" required inputMode="numeric" autoComplete="one-time-code" value={v} onInput={e => setV(e.currentTarget.value)} /></label>}
        {step === 'pass' && <label class="field"><span>Passwort</span><input type="password" required minLength={8} autoComplete="new-password" value={v} onInput={e => setV(e.currentTarget.value)} /><small>Mindestens 8 Zeichen</small></label>}
        {error && <p class="error" role="alert">{error}</p>}
        <button class="btn" disabled={busy}>{busy ? 'Einen Moment …' : 'Weiter'}</button>
      </form>
    </Sheet>
  )
}

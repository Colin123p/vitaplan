import { useEffect, useState } from 'preact/hooks'
import { Copy, Mail, QrCode, Send } from 'lucide-preact'
import QRCode from 'qrcode'
import { supa, call } from './supa'
import { S, flush, refresh, toast, type Note, type Person } from './store'
import { Avatar } from './people'
import { Ask, Sheet, go } from './ui'

export function Share({ note, online, close }: { note: Note; online: Set<string>; close: () => void }) {
  const [link, setLink] = useState<{ token: string; role: 'view' | 'edit' } | null>(null)
  const [state, setState] = useState<'load' | 'ok' | 'offline'>('load')
  const [qr, setQr] = useState('')
  const [remove, setRemove] = useState<Person | null>(null)
  const owner = note.role === 'owner', may = owner || note.invite

  const read = async () => {
    try {
      await flush()
      const { data, error } = await supa.from('note_links').select('token, role').eq('note_id', note.id).maybeSingle()
      if (error) throw error
      setLink(data as any); setState('ok')
    } catch { setState('offline') }
  }
  useEffect(() => { void read() }, [])

  const url = link ? `${location.origin}${location.pathname}#/s/${link.token}` : ''
  useEffect(() => { setQr('') }, [url])

  const run = async (f: () => Promise<unknown>) => {
    try { await f(); void refresh() } catch { toast('Das hat nicht geklappt. Prüfe deine Verbindung.') }
  }
  const setRole = (role: 'view' | 'edit' | null) => run(async () => setLink(await call('set_link', { p_id: note.id, p_role: role })))
  const title = note.title || 'Neue Notiz'

  return (
    <Sheet title="Teilen" close={close}>
      {state === 'offline' && <p class="muted">Zum Teilen brauchst du eine Internetverbindung. <button class="text" onClick={read}>Erneut versuchen</button></p>}
      {state === 'ok' && may && <section>
        <h3>Über einen Link</h3>
        {owner ? <div class="seg" role="radiogroup" aria-label="Was der Link erlaubt">
          {([[null, 'Aus'], ['view', 'Ansehen'], ['edit', 'Bearbeiten']] as const).map(([r, l]) => (
            <button key={l} role="radio" aria-checked={(link?.role ?? null) === r} onClick={() => setRole(r)}>{l}</button>
          ))}
        </div> : null}
        <p class="hint">{!link ? (owner ? 'Nur eingeladene Personen können die Notiz öffnen.' : 'Der Besitzer hat keinen Einladungslink eingeschaltet.')
          : link.role === 'edit' ? 'Wer den Link hat, kann mitschreiben. Zum Ansehen ist keine Anmeldung nötig.'
          : 'Wer den Link hat, kann die Notiz ansehen, auch ohne Anmeldung.'}</p>
        {link && <>
          <div class="acts">
            <button onClick={async () => {
              try { await navigator.clipboard.writeText(url); toast('Link kopiert') } catch { prompt('Link kopieren:', url) }
            }}><Copy /><span>Kopieren</span></button>
            {'share' in navigator && <button onClick={() => navigator.share({ title, text: `„${title}“ in Noto`, url }).catch(() => {})}><Send /><span>Senden</span></button>}
            <a href={`mailto:?subject=${encodeURIComponent('Einladung: ' + title)}&body=${encodeURIComponent(`${S.data.me.name} teilt eine Notiz mit dir:\n\n${url}`)}`}><Mail /><span>E-Mail</span></a>
            <button aria-pressed={!!qr} onClick={async () => setQr(qr ? '' : await QRCode.toDataURL(url, { margin: 2, width: 480 }))}><QrCode /><span>QR-Code</span></button>
          </div>
          {qr && <img class="qr" src={qr} alt="QR-Code mit dem Einladungslink" />}
        </>}
      </section>}
      <section>
        <h3>Teilnehmer</h3>
        <ul class="people">
          {note.people.map(p => (
            <li key={p.id}>
              <Avatar p={p} size={36} online={online.has(p.id)} />
              <div><b>{p.name}{p.id === S.uid && ' (du)'}</b>
                <small>{p.role === 'owner' ? 'Besitzer' : p.role === 'edit' ? 'Bearbeiten' : 'Nur ansehen'}{p.role !== 'owner' && p.invite && ', darf einladen'}{online.has(p.id) && ', online'}</small></div>
              {owner && p.role !== 'owner' && <select aria-label={'Rechte von ' + p.name} value={p.role + (p.invite ? '+' : '')}
                onChange={e => {
                  const v = e.currentTarget.value
                  if (v === 'x') { e.currentTarget.value = p.role + (p.invite ? '+' : ''); return setRemove(p) }
                  void run(() => call('set_member', { p_id: note.id, p_user: p.id, p_role: v.replace('+', ''), p_invite: v.endsWith('+') }))
                }}>
                <option value="view">Ansehen</option>
                <option value="edit">Bearbeiten</option>
                <option value="view+">Ansehen und einladen</option>
                <option value="edit+">Bearbeiten und einladen</option>
                <option value="x">Entfernen …</option>
              </select>}
            </li>
          ))}
        </ul>
        {!owner && <button class="btn soft danger" onClick={() => setRemove(note.people.find(p => p.id === S.uid)!)}>Notiz verlassen</button>}
      </section>
      {remove && (remove.id === S.uid
        ? <Ask title="Notiz verlassen?" text="Du siehst die Notiz danach nicht mehr. Mit einer neuen Einladung kannst du zurückkommen." yes="Verlassen" close={() => setRemove(null)}
            run={() => run(async () => { await call('remove_member', { p_id: note.id, p_user: S.uid }); go('/') })} />
        : <Ask title={`${remove.name} entfernen?`} text={link ? 'Der bisherige Einladungslink wird dabei durch einen neuen ersetzt.' : 'Die Notiz ist für diese Person dann nicht mehr sichtbar.'} yes="Entfernen" close={() => setRemove(null)}
            run={() => run(async () => { await call('remove_member', { p_id: note.id, p_user: remove.id }); await read() })} />)}
    </Sheet>
  )
}

// Durchläuft die App im Browser. Vorher: npm run db:start, npm run build:local, npm run preview -- --port 5173
const { chromium, devices } = require('playwright')
const assert = require('node:assert/strict')
const BASE = 'http://127.0.0.1:5173/', MAIL = 'http://127.0.0.1:54324', SHOTS = process.env.SHOTS
const wait = ms => new Promise(r => setTimeout(r, ms))
async function code(to) {
  for (let i = 0; i < 40; i++) {
    const { messages } = await (await fetch(`${MAIL}/api/v1/search?query=to:${encodeURIComponent(to)}`)).json()
    const m = messages[0]?.Subject.match(/\d{6}/)
    if (m) { await fetch(MAIL + '/api/v1/messages', { method: 'DELETE', body: JSON.stringify({ IDs: messages.map(x => x.ID) }) }); return m[0] }
    await wait(150)
  }
  throw new Error('Keine E-Mail für ' + to)
}
;(async () => {
  const b = await chromium.launch()
  const errors = []
  const person = async (name, dev) => {
    const ctx = await b.newContext({ ...dev, locale: 'de-DE' })
    const p = await ctx.newPage()
    p.setDefaultTimeout(8000)
    p.on('pageerror', e => errors.push(name + ': ' + e.message))
    p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET|WebSocket/.test(m.text())) errors.push(name + ': ' + m.text()) })
    p.ctx = ctx
    return p
  }
  const shot = async (p, n) => { if (SHOTS) { await wait(450); await p.screenshot({ path: `${SHOTS}/${n}.png` }) } }
  const step = async (n, f) => { const t = Date.now(); try { await f(); console.log('ok  ', n, Date.now() - t + 'ms') } catch (e) { console.log('FEHLT', n, '\n', e.message); for (const [k, p] of Object.entries(P)) await shot(p, 'fehler-' + k); console.log(errors); process.exit(1) } }
  const P = {}
  const anna = P.anna = await person('Anna', devices['iPhone 13']), ben = P.ben = await person('Ben', devices['Pixel 7']), cem = P.cem = await person('Cem', { viewport: { width: 1280, height: 800 } })
  const id = Date.now(), mailA = `anna${id}@example.com`, mailC = `cem${id}@example.com`, mailB = `ben${id}@example.com`
  const ink = p => p.locator('.tiptap'), has = (p, t, timeout = 6000) => p.locator('.tiptap', { hasText: t }).waitFor({ timeout })
  const tap = (p, name, o) => p.getByRole('button', { name, exact: true, ...o }).first().click()
  const text = p => ink(p).evaluate(e => { const c = e.cloneNode(true); c.querySelectorAll('.caret,.by,.ProseMirror-yjs-cursor').forEach(x => x.remove()); return c.innerText.replace(/\u2060/g, '') })
  const signup = async (p, name, mail) => {
    await p.goto(BASE)
    await p.getByLabel('Name').fill(name); await p.getByLabel('E-Mail').fill(mail); await p.getByLabel('Passwort').fill('geheim-123')
    await tap(p, 'Konto erstellen')
    await p.getByLabel('Code aus der E-Mail').fill(await code(mail)); await tap(p, 'Bestätigen')
    await p.getByRole('heading', { name: 'Hallo ' + name.split(' ')[0] }).waitFor()
  }
  let url, note
  await step('Konto mit E-Mail-Code', async () => { await anna.goto(BASE); await shot(anna, '01-anmeldung'); await signup(anna, 'Anna Berg', mailA); await signup(cem, 'Cem Yilmaz', mailC) })
  await step('Notiz schreiben, automatisch gespeichert', async () => {
    await shot(anna, '02-leer')
    await tap(anna, 'Neue Notiz'); await ink(anna).waitFor()
    await wait(300); await anna.keyboard.type('Wocheneinkauf'); await anna.keyboard.press('Enter')
    await tap(anna, 'Checkliste')
    for (const x of ['Milch', 'Brot', 'Tomaten', 'Kaffee']) { await anna.keyboard.type(x); await anna.keyboard.press('Enter') }
    await anna.keyboard.type('Olivenöl')
    await anna.getByText('Gespeichert').waitFor(); note = anna.url()
    await anna.reload(); await has(anna, 'Olivenöl')
  })
  await step('Link erstellen, QR-Code', async () => {
    await tap(anna, 'Teilen'); await anna.getByRole('radio', { name: 'Bearbeiten' }).click()
    const href = await anna.getByRole('link', { name: 'E-Mail' }).getAttribute('href')
    url = decodeURIComponent(href).match(/http\S+/)[0]
    await tap(anna, 'QR-Code'); await anna.locator('.qr').waitFor(); await shot(anna, '03-teilen')
    await tap(anna, 'Schließen')
  })
  await step('Ansehen ohne Anmeldung', async () => { await ben.goto(url); await has(ben, 'Tomaten'); assert.equal(await ink(ben).getAttribute('contenteditable'), 'false'); await shot(ben, '04-ansehen') })
  await step('Als Gast mitschreiben', async () => {
    await tap(ben, 'Mitschreiben'); await ben.getByLabel('Name').fill('Ben'); await tap(ben, 'Mitschreiben')
    await ben.locator('.tools').waitFor(); await has(ben, 'Tomaten')
    await cem.goto(url); await has(cem, 'Tomaten')
  })
  await step('Abhaken erscheint bei allen, mit Name', async () => {
    const t = Date.now()
    await ben.getByRole('checkbox', { name: 'Milch' }).click()
    await anna.locator('.by[title="Erledigt von Ben"]').waitFor(); console.log('     sichtbar nach', Date.now() - t, 'ms')
    await cem.locator('.by[title="Erledigt von Ben"]').waitFor()
  })
  await step('Gleichzeitig schreiben, nichts geht verloren', async () => {
    for (const p of [anna, ben, cem]) { await ink(p).locator('li').last().click(); await p.keyboard.press('End') }
    await Promise.all([[anna, 'ANNA'], [ben, 'BEN'], [cem, 'CEM']].map(async ([p, n]) => {
      await p.keyboard.press('Enter')
      for (let i = 0; i < 12; i++) { await p.keyboard.type(n + i + ' ', { delay: 12 }) }
    }))
    await anna.getByText(/schreib(t|en) …/).waitFor(); await shot(anna, '05-gemeinsam'); await shot(cem, '06-computer')
    await wait(1500)
    const [a, b2, c] = await Promise.all([anna, ben, cem].map(text))
    assert.equal(a, b2); assert.equal(a, c)
    for (const n of ['ANNA', 'BEN', 'CEM']) for (let i = 0; i < 12; i++) assert.ok(a.includes(n + i), n + i)
  })
  await step('Offline auf zwei Geräten, danach zusammengeführt', async () => {
    await ben.ctx.setOffline(true); await anna.ctx.setOffline(true)
    for (const [p, t] of [[ben, 'OFFLINEBEN'], [anna, 'OFFLINEANNA']]) { await ink(p).locator('li').first().click(); await p.keyboard.press('End'); await p.keyboard.type(' ' + t); await p.getByText('Offline, wird').waitFor() }
    await wait(500)
    await ben.reload(); await has(ben, 'OFFLINEBEN') // App startet auch ohne Internet
    await ben.locator('.bar .back').click()
    await ben.ctx.setOffline(false); await anna.ctx.setOffline(false)
    await has(cem, 'OFFLINEBEN', 20000); await has(cem, 'OFFLINEANNA', 20000); await has(anna, 'OFFLINEBEN', 20000)
    // Offline in der Notiz gestartet: danach muss auch die Live-Verbindung stehen
    await ben.ctx.setOffline(true); await ben.goto(note); await ben.reload(); await has(ben, 'Tomaten'); await ben.ctx.setOffline(false); await wait(2500)
    await ink(cem).locator('li').nth(1).click(); await cem.keyboard.press('End'); await cem.keyboard.type(' LIVEDANACH'); await has(ben, 'LIVEDANACH', 3000)
    await ben.locator('.bar .back').click()
  })
  await step('Offline angelegte Notiz kommt genau einmal an', async () => {
    await anna.locator('.bar .back').click(); await anna.ctx.setOffline(true)
    await tap(anna, 'Neue Notiz'); await ink(anna).waitFor(); await wait(300); await anna.keyboard.type('Unterwegs notiert')
    await anna.locator('.bar .back').click(); await anna.ctx.setOffline(false)
    const zwei = P.zwei = await person('AnnaTablet', { viewport: { width: 820, height: 1100 }, colorScheme: 'dark' })
    await zwei.goto(BASE); await tap(zwei, 'Ich habe schon ein Konto')
    await zwei.getByLabel('E-Mail').fill(mailA); await zwei.getByLabel('Passwort').fill('geheim-123'); await tap(zwei, 'Anmelden')
    await zwei.locator('.entries').getByText('Unterwegs notiert').waitFor({ timeout: 25000 }); await wait(500)
    assert.equal(await zwei.locator('.entries').getByText('Unterwegs notiert').count(), 1)
    await zwei.locator('.entries').getByText('Wocheneinkauf').click(); await has(zwei, 'Tomaten'); await shot(zwei, '07-tablet-dunkel')
  })
  await step('Formatierung, Verschieben, Rückgängig', async () => {
    await tap(cem, 'Neue Notiz'); await ink(cem).waitFor(); await wait(400)
    await cem.keyboard.type('Reise'); await cem.keyboard.press('Enter'); await tap(cem, 'Textformat')
    await tap(cem, 'Fett'); await cem.keyboard.type('wichtig'); await tap(cem, 'Fett'); await cem.keyboard.press('Enter')
    await tap(cem, 'Link'); await cem.getByLabel('Adresse').fill('beispiel.de'); await tap(cem, 'Einfügen'); await cem.keyboard.press('Enter')
    await tap(cem, 'Aufzählung'); await cem.keyboard.type('eins'); await cem.keyboard.press('Enter'); await cem.keyboard.type('zwei')
    await tap(cem, 'Zeile nach oben')
    assert.deepEqual(await cem.locator('.tiptap li').allInnerTexts(), ['zwei', 'eins'])
    await tap(cem, 'Rückgängig'); assert.deepEqual(await cem.locator('.tiptap li').allInnerTexts(), ['eins', 'zwei'])
    assert.equal(await cem.locator('.tiptap strong').innerText(), 'wichtig')
    assert.equal(await cem.locator('.tiptap a').getAttribute('href'), 'https://beispiel.de')
    await tap(cem, 'Link'); await cem.getByLabel('Adresse').fill('javascript:alert(1)'); await tap(cem, 'Einfügen'); await cem.getByText('nicht unterstützt').waitFor()
  })
  await step('Suche, Favorit, Ordner, Archiv, Papierkorb', async () => {
    await anna.getByLabel('Notizen durchsuchen').fill('tomaten'); await anna.getByText('1 Treffer').waitFor()
    await anna.getByLabel('Notizen durchsuchen').fill('cem'); await anna.getByText('1 Treffer').waitFor(); await tap(anna, 'Suche leeren')
    const act = async (n, a) => { await tap(anna, 'Aktionen für ' + n); await tap(anna, a) }
    await act('Wocheneinkauf', 'Zu Favoriten'); await tap(anna, 'Favoriten'); await anna.locator('.entries').getByText('Wocheneinkauf').waitFor(); await tap(anna, 'Notizen')
    await act('Unterwegs notiert', 'In Ordner verschieben'); await anna.locator('dialog').getByText('Neuer Ordner').click()
    await anna.getByLabel('Name').fill('Ideen'); await tap(anna, 'Erstellen'); await tap(anna, 'Ideen'); await anna.getByRole('heading', { name: 'Ideen' }).waitFor()
    assert.equal(await anna.locator('.entry').count(), 1); await tap(anna, 'Alle')
    await act('Unterwegs notiert', 'Archivieren'); await tap(anna, 'Archiv'); await act('Unterwegs notiert', 'Aus dem Archiv holen'); await anna.getByText('Archiv ist leer').waitFor(); await tap(anna, 'Zurück')
    await act('Unterwegs notiert', 'Löschen'); await tap(anna, 'Papierkorb'); await act('Unterwegs notiert', 'Wiederherstellen'); await tap(anna, 'Zurück')
    await anna.locator('.entries').getByText('Unterwegs notiert').waitFor()
    await act('Unterwegs notiert', 'Löschen'); await tap(anna, 'Papierkorb'); await act('Unterwegs notiert', 'Endgültig löschen'); await tap(anna, 'Löschen'); await anna.getByText('Papierkorb ist leer').waitFor(); await tap(anna, 'Zurück')
    for (const t of ['Urlaub Kroatien', 'Geschenkideen Papa', 'Umzug: offene Punkte', 'Rezept Linsensuppe']) { await tap(anna, 'Neue Notiz'); await ink(anna).waitFor(); await wait(350); await anna.keyboard.type(t); await anna.keyboard.press('Enter'); await anna.keyboard.type('Erste Gedanken dazu, Rest am Wochenende'); await anna.locator('.bar .back').click() }
    await wait(1200); await shot(anna, '08-start'); await tap(anna, 'Als Karten zeigen'); await shot(anna, '09-karten')
  })
  await step('Leere Notiz wird verworfen', async () => {
    const n = await anna.locator('.entry').count(); await tap(anna, 'Neue Notiz'); await ink(anna).waitFor(); await wait(300); await anna.locator('.bar .back').click(); await wait(600)
    assert.equal(await anna.locator('.entry').count(), n)
  })
  await step('Nur ansehen und Entfernen wirken sofort', async () => {
    await ben.goto(note); await has(ben, 'Tomaten'); await anna.goto(note); await has(anna, 'Tomaten'); await tap(anna, 'Teilen')
    await anna.getByLabel('Rechte von Ben').selectOption('view'); await ben.locator('.tools').waitFor({ state: 'detached' }); assert.equal(await ink(ben).getAttribute('contenteditable'), 'false')
    await shot(anna, '10-teilnehmer')
    await anna.getByLabel('Rechte von Ben').selectOption('x'); await tap(anna, 'Entfernen'); await ben.getByText('nicht mehr verfügbar').waitFor()
    await ben.goto(BASE + '#/'); await ben.goto(url); await ben.getByText('Dieser Link gilt nicht mehr').waitFor()
  })
  await step('Gast sichert sein Konto', async () => {
    await tap(ben, 'Zu meinen Notizen'); await tap(ben, 'Mein Konto'); await shot(ben, '11-einstellungen')
    await tap(ben, 'Konto anlegen'); await ben.getByLabel('E-Mail').fill(mailB); await tap(ben, 'Weiter'); await ben.getByLabel('Code aus der E-Mail').fill(await code(mailB)); await tap(ben, 'Weiter')
    await ben.locator('dialog').getByLabel('Passwort').fill('geheim-456'); await tap(ben, 'Weiter'); await ben.getByText(mailB).waitFor()
  })
  await step('Abmelden, Passwort zurücksetzen, Konto löschen', async () => {
    await tap(ben, 'Abmelden'); await tap(ben, 'Ich habe schon ein Konto'); await tap(ben, 'Passwort vergessen'); await ben.getByLabel('E-Mail').fill(mailB); await tap(ben, 'Code senden')
    await ben.getByLabel('Code aus der E-Mail').fill(await code(mailB)); await tap(ben, 'Bestätigen'); await ben.getByLabel('Passwort').fill('ganz-neu-789'); await tap(ben, 'Passwort speichern')
    await ben.getByRole('heading', { name: 'Hallo Ben' }).waitFor(); await tap(ben, 'Mein Konto'); await tap(ben, 'Konto löschen'); await tap(ben, 'Endgültig löschen'); await ben.getByRole('heading', { name: 'Konto erstellen' }).waitFor()
  })
  await step('Kein seitliches Überlaufen bei 320 px', async () => {
    await anna.setViewportSize({ width: 320, height: 568 }); for (const h of ['#/', '#/settings', note.slice(note.indexOf('#'))]) { await anna.goto(BASE + h); await wait(500); assert.ok(await anna.evaluate(() => document.documentElement.scrollWidth <= innerWidth), h) }
    await shot(anna, '12-klein')
  })
  console.log(errors.length ? errors : 'Keine Fehler in der Konsole')
  await b.close(); process.exit(errors.length ? 1 : 0)
})()

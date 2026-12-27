import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { guest, client, call, listen, wait } from './helper.mjs'

const denied = p => assert.rejects(p, e => e.code === '42501' || e.message === 'stale')
const [anna, ben, cem] = await Promise.all(['Anna', 'Ben', 'Cem'].map(guest))
after(() => { for (const c of [anna, ben, cem]) c.realtime.disconnect() })
const push = (c, id, t = 'Titel') => call(c, 'push_update', { p_id: id, p_data: 'AAA=', p_title: t, p_body: t, p_client: 'x' })
async function shared(role) {
  const id = randomUUID()
  await call(anna, 'create_note', { p_id: id })
  const link = await call(anna, 'set_link', { p_id: id, p_role: role })
  assert.equal(await call(ben, 'join_note', { p_token: link.token }), id)
  return { id, link }
}

test('Private Notizen sind für andere unsichtbar', async () => {
  const id = randomUUID()
  await call(anna, 'create_note', { p_id: id })
  await push(anna, id, 'Geheim')
  await denied(call(ben, 'load_note', { p_id: id }))
  await denied(push(ben, id))
  await denied(call(ben, 'trash_note', { p_id: id, p_trashed: true }))
  await denied(call(ben, 'set_link', { p_id: id, p_role: 'edit' }))
  await denied(call(ben, 'fix_text', { p_id: id, p_title: 'x', p_body: 'x' }))
  await denied(call(ben, 'compact_note', { p_id: id, p_ids: [], p_data: 'x' }))
  for (const t of ['notes', 'note_updates', 'note_links', 'note_members']) {
    const { data } = await ben.from(t).select('*').limit(1000)
    assert.ok(!data.some(r => (r.note_id ?? r.id) === id), t)
    const out = await client().from(t).select('*')
    assert.ok(out.error, 'ohne Anmeldung gesperrt: ' + t)
  }
  assert.ok(!(await call(ben, 'my_notes')).notes.some(n => n.id === id))
})

test('Direktes Schreiben in Tabellen ist gesperrt', async () => {
  const { id } = await shared('edit')
  assert.ok((await ben.from('note_members').update({ role: 'owner' }).eq('note_id', id)).error)
  assert.ok((await ben.from('notes').update({ owner: ben.uid }).eq('id', id)).error)
  assert.ok((await ben.from('note_updates').delete().eq('note_id', id)).error)
  assert.ok((await ben.from('note_members').insert({ note_id: id, user_id: cem.uid, role: 'edit' })).error)
})

test('Nur-ansehen darf lesen, aber nicht schreiben', async () => {
  const { id } = await shared('view')
  await push(anna, id)
  assert.equal((await call(ben, 'load_note', { p_id: id })).updates.length, 1)
  await denied(push(ben, id))
  await denied(call(ben, 'set_member', { p_id: id, p_user: ben.uid, p_role: 'edit', p_invite: true }))
  assert.equal((await ben.from('note_links').select('*').eq('note_id', id)).data.length, 0)
  await call(anna, 'set_member', { p_id: id, p_user: ben.uid, p_role: 'edit', p_invite: true })
  await push(ben, id)
  assert.equal((await ben.from('note_links').select('*').eq('note_id', id)).data.length, 1)
})

test('Ansehen ohne Anmeldung nur mit gültigem Link', async () => {
  const { id, link } = await shared('view')
  await push(anna, id, 'Hallo')
  const seen = await call(client(), 'peek_note', { p_token: link.token })
  assert.equal(seen.title, 'Hallo'); assert.equal(seen.updates.length, 1)
  assert.equal(await call(client(), 'peek_note', { p_token: 'falsch' }), null)
  await call(anna, 'set_link', { p_id: id, p_role: null })
  assert.equal(await call(client(), 'peek_note', { p_token: link.token }), null)
  await denied(call(client(), 'join_note', { p_token: link.token }))
})

test('Entfernte Personen verlieren Zugriff, Link und laufende Verbindung', async () => {
  const { id, link } = await shared('edit')
  const { chan } = await call(ben, 'load_note', { p_id: id })
  const live = await listen(ben, `note:${id}:${chan}`, 'update')
  await push(anna, id, 'eins'); await wait(700)
  assert.equal(live.got.length, 1)
  await call(anna, 'remove_member', { p_id: id, p_user: ben.uid })
  await push(anna, id, 'zwei'); await wait(700)
  assert.equal(live.got.length, 1, 'kein Empfang nach dem Entfernen')
  await denied(call(ben, 'load_note', { p_id: id }))
  assert.equal(await call(ben, 'join_note', { p_token: link.token }), null)
})

test('Echtzeit: Mitglieder empfangen, Fremde nicht, Fälschen geht nicht', async () => {
  const { id } = await shared('edit')
  const { chan } = await call(anna, 'load_note', { p_id: id })
  const topic = `note:${id}:${chan}`
  const a = await listen(anna, topic, 'update'), b = await listen(ben, topic, 'update')
  await Promise.all([assert.rejects(listen(cem, topic, 'update')), assert.rejects(listen(cem, 'user:' + anna.uid, 'changed'))])
  const list = await listen(ben, 'user:' + ben.uid, 'changed')
  const t = Date.now()
  await push(anna, id, 'neu')
  while (!b.got.length && Date.now() - t < 3000) await wait(10)
  console.log('Übertragung in ms:', Date.now() - t)
  assert.equal(b.got[0].data, 'AAA=')
  await wait(300); assert.ok(list.got.length)
  await b.ch.send({ type: 'broadcast', event: 'update', payload: { data: 'boese' } })
  await wait(500)
  assert.ok(!a.got.some(x => x.data === 'boese'))
})

test('Zusammenfassen verliert keine Einträge', async () => {
  const { id } = await shared('edit')
  for (let i = 0; i < 3; i++) await push(anna, id)
  const ids = (await call(anna, 'load_note', { p_id: id })).updates.map(u => u.id)
  await push(ben, id)
  await call(anna, 'compact_note', { p_id: id, p_ids: ids, p_data: 'BBB=' })
  assert.equal((await call(ben, 'load_note', { p_id: id })).updates.length, 2)
  await denied(call(ben, 'compact_note', { p_id: id, p_ids: ids, p_data: 'CCC=' }))
  assert.equal((await call(ben, 'load_note', { p_id: id })).updates.length, 2)
})

test('Papierkorb, Ordner und Konto löschen', async () => {
  const { id } = await shared('edit')
  await call(anna, 'trash_note', { p_id: id, p_trashed: true })
  await denied(call(ben, 'load_note', { p_id: id }))
  await call(anna, 'trash_note', { p_id: id, p_trashed: false })
  await call(anna, 'purge_note', { p_id: id })
  await call(ben, 'load_note', { p_id: id })
  const f = randomUUID()
  await call(anna, 'save_folder', { p_id: f, p_name: 'Privat' })
  await call(ben, 'set_note_folder', { p_id: id, p_folder: f })
  assert.equal((await call(ben, 'my_notes')).notes.find(n => n.id === id).folder, null, 'fremder Ordner')
  const dora = await guest('Dora')
  const d = randomUUID()
  await call(dora, 'create_note', { p_id: d })
  const l = await call(dora, 'set_link', { p_id: d, p_role: 'edit' })
  await call(ben, 'join_note', { p_token: l.token })
  await call(dora, 'delete_account')
  assert.ok(!(await call(ben, 'my_notes')).notes.some(n => n.id === d))
})

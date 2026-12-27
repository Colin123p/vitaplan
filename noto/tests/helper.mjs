import { createClient } from '@supabase/supabase-js'
import { execSync } from 'node:child_process'
const env = JSON.parse(execSync('npx supabase status -o json', { stdio: ['ignore', 'pipe', 'ignore'] }).toString())
export const url = env.API_URL, anon = env.ANON_KEY, mail = env.MAILPIT_URL
export const client = () => createClient(url, anon, { auth: { persistSession: false } })
export async function guest(name) {
  const c = client()
  const { data, error } = await c.auth.signInAnonymously({ options: { data: { name } } })
  if (error) throw error
  c.uid = data.user.id
  await c.realtime.setAuth()
  return c
}
export async function call(c, fn, args) {
  const { data, error } = await c.rpc(fn, args)
  if (error) throw Object.assign(new Error(error.message), { code: error.code })
  return data
}
export function listen(c, topic, event) {
  const got = []
  return new Promise((resolve, reject) => {
    const ch = c.channel(topic, { config: { private: true } })
      .on('broadcast', { event }, m => got.push(m.payload))
      .subscribe(s => {
        if (s === 'SUBSCRIBED') resolve({ got, ch })
        if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') { c.removeChannel(ch); reject(new Error(s)) }
      })
  })
}
export const wait = ms => new Promise(r => setTimeout(r, ms))

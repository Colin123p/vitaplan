// Kleiner Schlüssel-Wert-Speicher in IndexedDB für die Notizliste.
const open = new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('noto-list', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('kv')
  r.onsuccess = () => ok(r.result)
  r.onerror = () => no(r.error)
})
open.catch(() => {})

async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open
  return new Promise((ok, no) => {
    const r = f(db.transaction('kv', mode).objectStore('kv'))
    r.onsuccess = () => ok(r.result)
    r.onerror = () => no(r.error)
  })
}
export const kvGet = <T,>(k: string) => run<T | undefined>('readonly', s => s.get(k)).catch(() => undefined)
export const kvSet = (k: string, v: unknown) => run('readwrite', s => s.put(v, k)).catch(() => {})
export const kvClear = () => run('readwrite', s => s.clear()).catch(() => {})

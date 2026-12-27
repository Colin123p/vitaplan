export const COLORS = ['#cf2f66', '#bd450f', '#946000', '#2f7a35', '#0c736b', '#1f69c4', '#6a48dc', '#a02fa3']
export const initials = (name: string) =>
  name.trim().split(/\s+/).slice(0, 2).map(w => [...w][0] ?? '').join('').toUpperCase() || '?'

const box = (n: number) => ({ width: n + 'px', height: n + 'px', fontSize: n * 0.4 + 'px' })
export function Avatar({ p, size = 28, online }: { p: { name: string; color: number }; size?: number; online?: boolean }) {
  return (
    <span class={'avatar' + (online ? ' online' : '')} title={p.name}
      style={{ background: COLORS[p.color] ?? COLORS[0], ...box(size) }}>
      {initials(p.name)}
    </span>
  )
}
export function Stack({ people, size = 22, max = 3 }: { people: { id: string; name: string; color: number }[]; size?: number; max?: number }) {
  return (
    <span class="stack" aria-label={'Mit ' + people.map(p => p.name).join(', ')}>
      {people.slice(0, max).map(p => <Avatar key={p.id} p={p} size={size} />)}
      {people.length > max && <span class="avatar more" style={{ ...box(size) }}>+{people.length - max}</span>}
    </span>
  )
}

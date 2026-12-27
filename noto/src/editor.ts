import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import Collaboration from '@tiptap/extension-collaboration'
import CollaborationCaret from '@tiptap/extension-collaboration-caret'
import { TaskList, TaskItem } from '@tiptap/extension-list'
import { Placeholder } from '@tiptap/extensions'
import { TextSelection } from '@tiptap/pm/state'
import { yUndoPluginKey } from '@tiptap/y-tiptap'
import type * as Y from 'yjs'
import type { Awareness } from 'y-protocols/awareness'
import { COLORS, initials } from './people'

interface Who { id: string; name: string; color: number }

/** Listenpunkt, der sich merkt, wer ihn abgehakt hat. */
const Task = (who: () => Who | null) => TaskItem.extend({
  addAttributes() {
    const keep = (name: string) => ({
      default: null, keepOnSplit: false,
      parseHTML: (e: HTMLElement) => e.getAttribute(name),
      renderHTML: (a: Record<string, unknown>) => (a[name] == null ? {} : { [name]: a[name] }),
    })
    return { ...this.parent?.(), 'data-by': keep('data-by'), 'data-color': keep('data-color') }
  },
  addNodeView() {
    return ({ node, getPos, editor }) => {
      const dom = document.createElement('li')
      const box = document.createElement('button')
      const contentDOM = document.createElement('div')
      const by = document.createElement('span')
      box.type = 'button'
      box.className = 'box'
      box.contentEditable = by.contentEditable = 'false'
      box.setAttribute('role', 'checkbox')
      by.className = 'by'
      let current = node
      const paint = () => {
        const { checked, 'data-by': name, 'data-color': color } = current.attrs
        dom.dataset.checked = String(!!checked)
        box.setAttribute('aria-checked', String(!!checked))
        box.setAttribute('aria-label', current.firstChild?.textContent || 'Leerer Punkt')
        const c = COLORS[Number(color)]
        dom.style.setProperty('--who', checked && name && c ? c : '')
        by.hidden = !checked || !name
        by.textContent = name ? initials(String(name)) : ''
        by.title = name ? 'Erledigt von ' + name : ''
      }
      box.addEventListener('mousedown', e => e.preventDefault())
      box.addEventListener('click', () => {
        const pos = getPos()
        if (!editor.isEditable || pos === undefined) return
        const checked = !current.attrs.checked
        const me = checked ? who() : null
        editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, {
          ...current.attrs, checked, 'data-by': me?.name ?? null, 'data-color': me ? String(me.color) : null,
        }))
        if (checked) navigator.vibrate?.(8)
      })
      paint()
      dom.append(box, contentDOM, by)
      return {
        dom, contentDOM,
        update(n) { if (n.type !== current.type) return false; current = n; paint(); return true },
        ignoreMutation: m => m.type !== 'selection' && !contentDOM.contains(m.target),
        stopEvent: e => box.contains(e.target as Node),
      }
    }
  },
}).configure({ nested: true })

export function createEditor(o: {
  element: HTMLElement; doc: Y.Doc; editable: boolean; who: () => Who | null; awareness?: Awareness
}) {
  const me = o.who()
  return new Editor({
    element: o.element,
    editable: o.editable,
    editorProps: { attributes: { 'aria-label': 'Notiz', autocapitalize: 'sentences', spellcheck: 'true' } },
    extensions: [
      StarterKit.configure({
        undoRedo: false, heading: { levels: [1, 2] },
        link: { openOnClick: true, autolink: true, defaultProtocol: 'https' },
      }),
      TaskList,
      Task(o.who),
      Placeholder.configure({ placeholder: ({ pos }) => (pos === 0 ? 'Titel' : ''), showOnlyWhenEditable: true }),
      Collaboration.configure({ document: o.doc }),
      ...(o.awareness && me ? [CollaborationCaret.configure({
        provider: { awareness: o.awareness },
        user: { id: me.id, name: me.name, color: COLORS[me.color] },
        render: (u: Record<string, any>) => {
          const c = document.createElement('span')
          c.className = 'caret'
          c.style.setProperty('--who', u.color)
          const l = document.createElement('span')
          l.textContent = String(u.name ?? '').slice(0, 60)
          c.append(l)
          return c
        },
      })] : []),
    ],
  })
}

/** Verschiebt den Listenpunkt oder Absatz am Cursor um eine Stelle. */
export function moveLine(editor: Editor, dir: -1 | 1) {
  const { state } = editor
  const { $from } = state.selection
  let depth = 1
  for (let d = $from.depth; d > 0; d--) {
    if (['taskItem', 'listItem'].includes($from.node(d).type.name)) { depth = d; break }
  }
  if ($from.depth < depth) return
  const parent = $from.node(depth - 1), index = $from.index(depth - 1), node = $from.node(depth)
  const other = index + dir
  if (other < 0 || other >= parent.childCount) return
  const start = $from.before(depth), size = parent.child(other).nodeSize
  const target = dir < 0 ? start - size : start + size
  const tr = state.tr.delete(start, start + node.nodeSize).insert(target, node)
  tr.setSelection(TextSelection.near(tr.doc.resolve(target + ($from.pos - start))))
  // Eigener Schritt, damit „Rückgängig“ nur das Verschieben zurücknimmt
  yUndoPluginKey.getState(state)?.undoManager.stopCapturing()
  editor.view.dispatch(tr.scrollIntoView())
}

export function countDone(editor: Editor) {
  let n = 0
  editor.state.doc.descendants(x => { if (x.type.name === 'taskItem' && x.attrs.checked) n++ })
  return n
}

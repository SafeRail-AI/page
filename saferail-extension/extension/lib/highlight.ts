/**
 * Marks flagged text inside the user's editor without touching the editor's DOM.
 *
 * The previous implementation rewrote `innerHTML` to wrap matches in <span>s.
 * In real-time mode that runs while the user is typing, which resets the caret,
 * breaks the undo stack and fights rich editors (Gmail, Slack, Outlook).
 * The CSS Custom Highlight API paints a Range instead, so the document is untouched.
 */

export type Severity = "warn" | "crit"

const STYLE_ID = "saferail-highlight-style"
const NAMES: Record<Severity, string> = {
  warn: "saferail-warn",
  crit: "saferail-crit"
}

const supported = () =>
  typeof CSS !== "undefined" &&
  "highlights" in CSS &&
  typeof (window as any).Highlight === "function"

const ensureStyle = () => {
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement("style")
  style.id = STYLE_ID
  style.textContent = `
::highlight(${NAMES.warn}) {
  text-decoration-line: underline;
  text-decoration-style: wavy;
  text-decoration-color: #c9841f;
  text-decoration-thickness: 1.5px;
  text-underline-offset: 3px;
  background-color: rgba(201, 132, 31, 0.12);
}
::highlight(saferail-pending) {
  background-color: rgba(42, 85, 196, 0.12);
}
::highlight(${NAMES.crit}) {
  text-decoration-line: underline;
  text-decoration-style: wavy;
  text-decoration-color: #d33d3d;
  text-decoration-thickness: 1.5px;
  text-underline-offset: 3px;
  background-color: rgba(211, 61, 61, 0.12);
}`
  ;(document.head || document.documentElement).appendChild(style)
}

const normalise = (s: string) =>
  s.replace(/[\u00a0\u2007\u202f]/g, " ").normalize("NFC").toLowerCase()

/** Builds a Range covering the first occurrence of `needle` inside `root`'s text nodes. */
export const findRange = (root: HTMLElement, needle: string): Range | null => {
  const target = normalise(needle.trim())
  if (!target) return null

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes: { node: Text; start: number }[] = []
  let text = ""
  let n: Node | null
  while ((n = walker.nextNode())) {
    const t = n as Text
    nodes.push({ node: t, start: text.length })
    text += t.data
  }

  const haystack = normalise(text)
  const at = haystack.indexOf(target)
  if (at < 0) return null
  const end = at + target.length

  const locate = (offset: number, preferEnd: boolean) => {
    for (let i = nodes.length - 1; i >= 0; i--) {
      const { node, start } = nodes[i]
      if (preferEnd ? start < offset : start <= offset) {
        return { node, offset: Math.min(offset - start, node.data.length) }
      }
    }
    return null
  }

  const a = locate(at, false)
  const b = locate(end, true)
  if (!a || !b) return null
  const range = document.createRange()
  range.setStart(a.node, a.offset)
  range.setEnd(b.node, b.offset)
  return range
}

export const clearHighlight = () => {
  if (!supported()) return
  const reg = (CSS as any).highlights
  reg.delete(NAMES.warn)
  reg.delete(NAMES.crit)
}

/** Tints the whole editor while a rewrite is being drafted, so the user sees what will change. */
export const markPending = (el: HTMLElement) => {
  if (!el || !supported() || el.tagName === "INPUT" || el.tagName === "TEXTAREA") return
  ensureStyle()
  const range = document.createRange()
  range.selectNodeContents(el)
  ;(CSS as any).highlights.set("saferail-pending", new (window as any).Highlight(range))
}

export const clearPending = () => {
  if (supported()) (CSS as any).highlights.delete("saferail-pending")
}

/** Returns the painted range (or null when the text can't be located or the API is missing). */
export const applyHighlight = (
  el: HTMLElement,
  needle: string,
  severity: Severity
): Range | null => {
  clearHighlight()
  if (!needle || !el || !supported()) return null
  if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") return null
  const range = findRange(el, needle)
  if (!range) return null
  ensureStyle()
  const Highlight = (window as any).Highlight
  ;(CSS as any).highlights.set(NAMES[severity], new Highlight(range))
  return range
}

/** Moves the editor's selection onto the flagged text so the user can see and fix it. */
export const revealInEditor = (el: HTMLElement, needle: string) => {
  if (!el || !needle) return
  if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
    const field = el as HTMLInputElement | HTMLTextAreaElement
    const i = normalise(field.value).indexOf(normalise(needle.trim()))
    if (i < 0) return
    field.focus()
    field.setSelectionRange(i, i + needle.trim().length)
    return
  }
  const range = findRange(el, needle)
  if (!range) return
  el.focus()
  const sel = window.getSelection()
  sel?.removeAllRanges()
  sel?.addRange(range)
  const node = range.startContainer.parentElement
  node?.scrollIntoView({ block: "nearest", behavior: "smooth" })
}

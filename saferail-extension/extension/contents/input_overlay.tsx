import styleText from "data-text:./input_overlay.css"
import localUnsafeDomainsText from "data-text:../assets/unsafe_domains.txt"
import type { PlasmoCSConfig } from "plasmo"
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"

import { sendToBackground } from "@plasmohq/messaging"
import { useStorage } from "@plasmohq/storage/hook"

import {
  IconAlert,
  IconBlock,
  IconCheck,
  IconCopy,
  IconLock,
  IconMinus,
  IconOffline,
  IconPen,
  IconRefresh,
  Mark
} from "../components/icons"
import { KEYS, normalizeHost, type CheckStatus } from "../lib/constants"
import {
  applyHighlight,
  clearHighlight,
  revealInEditor,
  type Severity
} from "../lib/highlight"

export const config: PlasmoCSConfig = {
  matches: ["<all_urls>"]
}

export const getStyle = () => {
  const style = document.createElement("style")
  style.textContent = styleText
  return style
}

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

type UiState = "idle" | "scanning" | "clear" | "review" | "violation" | "unavailable"
type Corner = "tl" | "tr" | "bl" | "br"

type Result = {
  status: CheckStatus
  explanation: string
  highlight: string | null
  rule: string | null
  confidential: boolean
  checkedAt: number
}

type Rewrite =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "ready"; text: string }
  | { state: "error"; message: string }

const EMPTY: Result = {
  status: "grey",
  explanation: "",
  highlight: null,
  rule: null,
  confidential: false,
  checkedAt: 0
}

const MARGIN = 16
// Real-time cadence: a short pause after a sentence ends, a longer one mid-sentence.
const DELAY_SENTENCE_END = 800
const DELAY_TYPING = 2000

/* ------------------------------------------------------------------ */
/* Page helpers (unchanged behaviour from the original content script) */
/* ------------------------------------------------------------------ */

const NON_TEXT_INPUTS = [
  "checkbox",
  "radio",
  "button",
  "submit",
  "reset",
  "hidden",
  "range",
  "color",
  "file",
  "image",
  // Never send credentials to the analysis backend.
  "password"
]

const isTextField = (el: Element | null): el is HTMLElement => {
  if (!el || !(el instanceof HTMLElement)) return false
  if (el.getAttribute("class") === "elementToProof") return true
  if (el.getAttribute("aria-label") === "Message body") return true
  const editableClass = (e: HTMLElement) =>
    e.classList.contains("editable") || e.classList.contains("textarea")
  if (editableClass(el) || (el.parentElement && editableClass(el.parentElement)))
    return true
  if (el.tagName === "TEXTAREA") return true
  if (el.tagName === "INPUT") {
    const type = el.getAttribute("type")?.toLowerCase() || "text"
    return !NON_TEXT_INPUTS.includes(type)
  }
  return el.isContentEditable
}

const readText = (el: HTMLElement) =>
  el.tagName === "INPUT" || el.tagName === "TEXTAREA"
    ? (el as HTMLInputElement).value || ""
    : el.innerText || ""

const platformName = () => {
  const host = location.hostname.toLowerCase()
  if (host.includes("mail.google.com")) return "Gmail"
  if (host.includes("outlook")) return "Outlook"
  if (host.includes("slack")) return "Slack"
  if (host.includes("teams")) return "Teams"
  if (host.includes("linkedin")) return "LinkedIn"
  if (host.includes("chatgpt") || host.includes("openai")) return "ChatGPT"
  if (host.includes("claude.ai")) return "Claude"
  if (host.includes("gemini.google")) return "Gemini"
  return "General Web"
}

const senderEmail = (): string => {
  try {
    const profile = document.querySelector(
      'a[href^="https://accounts.google.com/SignOutOptions"]'
    )
    const m1 = profile?.getAttribute("title")?.match(/\(([^)]+)\)/)
    if (m1?.[1]) return m1[1].trim()

    const account = document.querySelector('div[aria-label^="Google Account:"]')
    const m2 = account?.getAttribute("aria-label")?.match(/\(([^)]+)\)/)
    if (m2?.[1]) return m2[1].trim()

    const gb = document.querySelector(".gb_d.gb_Qa.gb_h, .gb_b.gb_da")
    const m3 = gb
      ?.getAttribute("aria-label")
      ?.match(/([^:\s()]+@[^:\s()]+\.[a-zA-Z]+)/)
    if (m3) return m3[0].trim()

    const outlook = document.querySelector('#O365_HeaderLeftRegion div[title*="@"]')
    const t = outlook?.getAttribute("title")
    if (t?.includes("@")) return t.trim()
  } catch (e) {
    console.error("SafeRail: sender lookup failed", e)
  }
  return "sender@company.com"
}

const recipientEmails = (): string[] => {
  const out: string[] = []
  try {
    document.querySelectorAll("span[email], div[email]").forEach((el) => {
      const v = el.getAttribute("email")
      if (v?.includes("@")) out.push(v.trim().toLowerCase())
    })
    document.querySelectorAll("[data-hovercard-id]").forEach((el) => {
      const v = el.getAttribute("data-hovercard-id")
      if (v?.includes("@")) out.push(v.trim().toLowerCase())
    })
    document.querySelectorAll('[data-emailaddress], [title*="@"]').forEach((el) => {
      const v = el.getAttribute("data-emailaddress") || el.getAttribute("title")
      if (v?.includes("@") && !v.includes("SignOut") && !v.includes("Account")) {
        const m = v.match(/<([^>]+)>/) || v.match(/([^<>\s@]+@[^<>\s@]+\.[a-zA-Z]+)/)
        if (m) out.push(m[0].replace(/[<>]/g, "").trim().toLowerCase())
      }
    })
  } catch (e) {
    console.error("SafeRail: recipient lookup failed", e)
  }
  return [...new Set(out)]
}

/** Writes text in a way rich editors and framework-controlled inputs both notice. */
const writeText = (el: HTMLElement, text: string) => {
  el.focus()
  let ok = false
  try {
    if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
      ;(el as HTMLInputElement).select()
    } else {
      const sel = window.getSelection()
      const range = document.createRange()
      range.selectNodeContents(el)
      sel?.removeAllRanges()
      sel?.addRange(range)
    }
    // execCommand keeps the editor's undo stack and its internal model in sync.
    ok = document.execCommand("insertText", false, text)
  } catch {
    ok = false
  }
  if (!ok || readText(el).trim() !== text.trim()) {
    if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
      ;(el as HTMLInputElement).value = text
    } else {
      el.innerText = text
    }
    el.dispatchEvent(new Event("input", { bubbles: true }))
  }
}

const deriveState = (r: Result, loading: boolean): UiState => {
  if (loading) return "scanning"
  switch (r.status) {
    case "green":
      return "clear"
    case "warn":
      return "review"
    case "clear_warn":
      return "violation"
    case "error":
      return "unavailable"
    default:
      return r.explanation.trim() ? "unavailable" : "idle"
  }
}

const LABEL: Record<UiState, string> = {
  idle: "Monitoring",
  scanning: "Checking",
  clear: "No issues",
  review: "Review suggested",
  violation: "Policy violation",
  unavailable: "Check unavailable"
}

const formatTime = (ts: number) =>
  ts
    ? new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(
        ts
      )
    : ""

const needsSignIn = (msg: string) => /log in|sign in|unauthori[sz]ed|authenticat/i.test(msg)

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

const Glyph = ({ state }: { state: UiState }) => {
  if (state === "scanning")
    return (
      <svg className="sr-spinner" viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="10" cy="10" r="7" className="sr-spinner-track" />
        <circle cx="10" cy="10" r="7" className="sr-spinner-arc" />
      </svg>
    )
  if (state === "clear") return <IconCheck />
  if (state === "review") return <IconAlert />
  if (state === "violation") return <IconBlock />
  if (state === "unavailable") return <IconOffline />
  return <Mark size={16} />
}

const keep = (e: React.MouseEvent | React.PointerEvent) => {
  // Keep focus (and the caret) in the user's editor when interacting with the widget.
  e.preventDefault()
  e.stopPropagation()
}

const ComplianceWidget = () => {
  const [themePref] = useStorage(KEYS.theme, "system")
  const [protectionEnabled] = useStorage<boolean>(KEYS.protectionEnabled, true)
  const [pausedHosts] = useStorage<string[]>(KEYS.pausedHosts, [])
  const [corner, setCorner] = useStorage<Corner>("widgetCorner", "br")

  const host = normalizeHost(location.hostname)
  const active =
    protectionEnabled !== false && !(pausedHosts || []).includes(host)

  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false
  )
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)")
    if (!mq) return
    const on = (e: MediaQueryListEvent) => setSystemDark(e.matches)
    mq.addEventListener?.("change", on)
    return () => mq.removeEventListener?.("change", on)
  }, [])
  const theme =
    (themePref || "system") === "system" ? (systemDark ? "dark" : "light") : themePref

  const [visible, setVisible] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<Result>(EMPTY)
  const [unsafeMatch, setUnsafeMatch] = useState<string | null>(null)
  const [rewrite, setRewrite] = useState<Rewrite>({ state: "idle" })
  const [copied, setCopied] = useState(false)
  const [dragging, setDragging] = useState(false)

  const rootRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<HTMLElement | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const seqRef = useRef(0)
  const lastTextRef = useRef("")
  const pointerOverRef = useRef(false)
  const unsafeDomainsRef = useRef<string[]>([])
  const dismissedKeyRef = useRef("")
  const activeRef = useRef(active)
  const programmaticRef = useRef(false)

  activeRef.current = active
  const state = deriveState(result, loading)
  const problem = state === "review" || state === "violation"

  /* ---------- policy data ---------- */

  useEffect(() => {
    if (!active) return
    let cancelled = false
    const parse = (s: string) =>
      s
        .split("\n")
        .map((d) => d.trim().toLowerCase())
        .filter(Boolean)
    ;(async () => {
      try {
        const res = await sendToBackground({ name: "get-settings" })
        if (!cancelled && res?.settings?.unsafe_domains) {
          unsafeDomainsRef.current = parse(res.settings.unsafe_domains)
          return
        }
      } catch (e) {
        console.error("SafeRail: failed to load remote domain list", e)
      }
      if (!cancelled) unsafeDomainsRef.current = parse(localUnsafeDomainsText)
    })()
    return () => {
      cancelled = true
    }
  }, [active])

  /* ---------- checking ---------- */

  const resetTo = useCallback((r: Result) => {
    seqRef.current++
    setLoading(false)
    setResult(r)
    setRewrite({ state: "idle" })
    setUnsafeMatch(null)
    clearHighlight()
  }, [])

  const runCheck = useCallback(async (el: HTMLElement, force = false) => {
    const text = readText(el)
    const trimmed = text.trim()

    if (!trimmed) {
      lastTextRef.current = ""
      resetTo(EMPTY)
      return
    }
    if (!force && trimmed === lastTextRef.current) return

    const id = ++seqRef.current
    setLoading(true)
    setRewrite({ state: "idle" })

    const currentHost = location.hostname.toLowerCase()
    const unsafe =
      unsafeDomainsRef.current.find((d) => currentHost.includes(d)) || null

    let res: any
    try {
      res = await sendToBackground({
        name: "check-text",
        body: {
          text,
          platform: platformName(),
          senderEmail: senderEmail(),
          recipientEmails: recipientEmails()
        }
      })
    } catch (e) {
      res = { status: "grey", explanation: "SafeRail background service is not responding." }
    }

    // A newer check started while this one was in flight: drop the stale answer.
    if (id !== seqRef.current) return

    let status: CheckStatus = res?.status || "grey"
    const confidential = !!res?.confidential
    if (unsafe || confidential) status = "clear_warn"

    const next: Result = {
      status,
      explanation: (res?.explanation || "").trim(),
      highlight: res?.highlight || null,
      rule: res?.rule || null,
      confidential,
      checkedAt: Date.now()
    }

    lastTextRef.current = trimmed
    setUnsafeMatch(unsafe)
    setResult(next)
    setLoading(false)

    if ((status === "warn" || status === "clear_warn") && next.highlight) {
      applyHighlight(el, next.highlight, status === "clear_warn" ? "crit" : "warn")
    } else {
      clearHighlight()
    }
  }, [resetTo])

  /* ---------- page listeners (bound once; read live values through refs) ---------- */

  useEffect(() => {
    const onInput = (e: Event) => {
      if (!activeRef.current || programmaticRef.current) return
      const target = e.target as HTMLElement
      if (!isTextField(target)) return
      editorRef.current = target
      setVisible(true)

      if (timerRef.current) clearTimeout(timerRef.current)
      const text = readText(target).trim()
      const ended = /[.!?\n]$/.test(text)
      timerRef.current = setTimeout(
        () => runCheck(target),
        ended ? DELAY_SENTENCE_END : DELAY_TYPING
      )
    }

    const onFocusIn = (e: FocusEvent) => {
      if (!activeRef.current) return
      const target = e.target as HTMLElement
      if (!isTextField(target)) return

      if (editorRef.current !== target) {
        editorRef.current = target
        lastTextRef.current = ""
        dismissedKeyRef.current = ""
        resetTo(EMPTY)
        setExpanded(false)
      }
      setVisible(true)
      if (readText(target).trim()) runCheck(target)
    }

    const onFocusOut = () => {
      setTimeout(() => {
        if (pointerOverRef.current) return
        const activeEl = document.activeElement as HTMLElement | null
        if (isTextField(activeEl)) return
        // Our own shadow host keeps focus when buttons inside the widget are used.
        if (activeEl && rootRef.current?.getRootNode() instanceof ShadowRoot) {
          const host = (rootRef.current.getRootNode() as ShadowRoot).host
          if (activeEl === host) return
        }
        setVisible(false)
        setExpanded(false)
      }, 120)
    }

    document.addEventListener("input", onInput, true)
    document.addEventListener("focusin", onFocusIn, true)
    document.addEventListener("focusout", onFocusOut, true)
    return () => {
      document.removeEventListener("input", onInput, true)
      document.removeEventListener("focusin", onFocusIn, true)
      document.removeEventListener("focusout", onFocusOut, true)
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [runCheck, resetTo])

  // Protection switched off (globally or for this site): tear everything down.
  useEffect(() => {
    if (active) return
    if (timerRef.current) clearTimeout(timerRef.current)
    resetTo(EMPTY)
    setVisible(false)
    setExpanded(false)
  }, [active, resetTo])

  // Open the panel by itself when a new problem appears. A problem the user
  // already collapsed stays collapsed until its content changes.
  useEffect(() => {
    if (!problem) return
    const key = `${result.status}|${result.explanation}|${result.highlight}`
    if (key !== dismissedKeyRef.current) setExpanded(true)
  }, [problem, result])

  const collapse = () => {
    if (problem) {
      dismissedKeyRef.current = `${result.status}|${result.explanation}|${result.highlight}`
    }
    setExpanded(false)
  }

  /* ---------- actions ---------- */

  const recheck = () => {
    if (editorRef.current) runCheck(editorRef.current, true)
  }

  const requestRewrite = async () => {
    const el = editorRef.current
    if (!el) return
    const text = readText(el)
    if (!text.trim()) return
    setRewrite({ state: "loading" })
    try {
      const res = await sendToBackground({ name: "rewrite-text", body: { text } })
      if (res?.rewrittenText) setRewrite({ state: "ready", text: res.rewrittenText })
      else setRewrite({ state: "error", message: res?.error || "No rewrite was returned." })
    } catch (e: any) {
      setRewrite({ state: "error", message: e?.message || "Rewrite failed." })
    }
  }

  const applyRewrite = () => {
    const el = editorRef.current
    if (!el || rewrite.state !== "ready") return
    if (timerRef.current) clearTimeout(timerRef.current)
    programmaticRef.current = true
    writeText(el, rewrite.text)
    programmaticRef.current = false
    clearHighlight()
    // The backend's rewrite is trusted as compliant, matching the original flow.
    lastTextRef.current = rewrite.text.trim()
    seqRef.current++
    setLoading(false)
    setRewrite({ state: "idle" })
    setResult({
      ...EMPTY,
      status: "green",
      explanation: "Rewrite applied. Your text now follows policy.",
      checkedAt: Date.now()
    })
    setTimeout(() => setExpanded(false), 1400)
  }

  const copyRewrite = async () => {
    if (rewrite.state !== "ready") return
    try {
      await navigator.clipboard.writeText(rewrite.text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1400)
    } catch {
      /* clipboard can be blocked by the page's permissions policy */
    }
  }

  const openDashboard = () => sendToBackground({ name: "open-dashboard" }).catch(() => {})

  /* ---------- drag & corner snapping (FLIP, transform-only) ---------- */

  const drag = useRef({ id: -1, sx: 0, sy: 0, moved: false })

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    if ((e.target as HTMLElement).closest("button")) return
    e.preventDefault()
    drag.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (d.id !== e.pointerId) return
    const dx = e.clientX - d.sx
    const dy = e.clientY - d.sy
    if (!d.moved && Math.hypot(dx, dy) < 4) return
    if (!d.moved) {
      d.moved = true
      setDragging(true)
    }
    const el = rootRef.current
    if (el) {
      el.style.transition = "none"
      el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`
    }
  }

  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current
    if (d.id !== e.pointerId) return
    drag.current.id = -1
    const el = rootRef.current
    if (!d.moved || !el) {
      if (!expanded) setExpanded(true)
      return
    }
    setDragging(false)

    const rect = el.getBoundingClientRect()
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    const next: Corner = `${cy < innerHeight / 2 ? "t" : "b"}${
      cx < innerWidth / 2 ? "l" : "r"
    }` as Corner

    // FLIP: where would the widget sit at the new corner? Start from the current
    // spot (as an offset from there) and animate the offset back to zero.
    const left = next[1] === "l" ? MARGIN : innerWidth - MARGIN - rect.width
    const top = next[0] === "t" ? MARGIN : innerHeight - MARGIN - rect.height
    el.style.transition = "none"
    el.style.transform = `translate3d(${rect.left - left}px, ${rect.top - top}px, 0)`
    setCorner(next)
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        el.style.transition = ""
        el.style.transform = ""
      })
    )
  }

  /* ---------- reduce layout thrash when expanded near the viewport edge ---------- */

  useLayoutEffect(() => {
    const el = rootRef.current
    if (!el) return
    el.style.setProperty("--sr-max-h", `${Math.max(240, innerHeight - MARGIN * 2)}px`)
  }, [expanded])

  if (!active) return null

  const severity: Severity | null =
    state === "violation" ? "crit" : state === "review" ? "warn" : null
  const signIn = state === "unavailable" && needsSignIn(result.explanation)
  const title =
    state === "violation" && result.confidential
      ? "Sensitive data detected"
      : state === "violation" && unsafeMatch && !result.explanation
        ? "Restricted site"
        : LABEL[state]

  return (
    <div
      ref={rootRef}
      className={`sr-root theme-${theme} corner-${corner || "br"}`}
      data-state={state}
      data-visible={visible}
      data-expanded={expanded}
      data-dragging={dragging}
      onPointerEnter={() => (pointerOverRef.current = true)}
      onPointerLeave={() => (pointerOverRef.current = false)}
      onKeyDown={(e) => e.key === "Escape" && collapse()}>
      <section className="sr-card" aria-label="SafeRail compliance check">
        <header
          className="sr-head"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          title={expanded ? "Drag to move" : "Open SafeRail · drag to move"}>
          <span className="sr-glyph" key={`g-${state}`}>
            <Glyph state={state} />
          </span>
          <span className="sr-title" role="status" aria-live="polite" key={`t-${title}`}>
            {title}
          </span>
          <span className="sr-head-actions">
            <button
              type="button"
              className="sr-icon-btn"
              onMouseDown={keep}
              onClick={recheck}
              disabled={loading || !editorRef.current}
              aria-label="Check again"
              title="Check again">
              <IconRefresh />
            </button>
            <button
              type="button"
              className="sr-icon-btn"
              onMouseDown={keep}
              onClick={collapse}
              aria-label="Minimize"
              title="Minimize">
              <IconMinus />
            </button>
          </span>
        </header>

        <div className="sr-collapse" data-open={expanded} aria-hidden={!expanded}>
          <div className="sr-collapse-inner">
            <div className="sr-body">
              <div className="sr-meta">
                <span>{platformName()}</span>
                {result.checkedAt > 0 && (
                  <>
                    <span className="sr-sep" aria-hidden="true" />
                    <span>Checked {formatTime(result.checkedAt)}</span>
                  </>
                )}
                <span className="sr-sep" aria-hidden="true" />
                <span className="sr-live">
                  <span className="sr-live-dot" />
                  Real-time
                </span>
              </div>

              {unsafeMatch && (
                <div className="sr-notice">
                  <IconLock />
                  <span>
                    <strong>{unsafeMatch}</strong> is on your organization's restricted
                    list. Avoid sharing company information here.
                  </span>
                </div>
              )}

              {state === "idle" && (
                <p className="sr-text sr-muted">
                  Your text is checked against your organization's policies as you
                  type. Nothing is flagged yet.
                </p>
              )}

              {state === "scanning" && (
                <div className="sr-skeleton" aria-hidden="true">
                  <span style={{ width: "92%" }} />
                  <span style={{ width: "74%" }} />
                </div>
              )}

              {state !== "idle" && state !== "scanning" && result.explanation && (
                <p className="sr-text">{result.explanation}</p>
              )}

              {state === "clear" && !result.explanation && (
                <p className="sr-text sr-muted">No policy issues found in this text.</p>
              )}

              {problem && result.highlight && (
                <div className="sr-block">
                  <div className="sr-block-head">
                    <span className="sr-label">Flagged text</span>
                    <button
                      type="button"
                      className="sr-link"
                      onMouseDown={keep}
                      onClick={() =>
                        editorRef.current &&
                        revealInEditor(editorRef.current, result.highlight!)
                      }>
                      Show in text
                    </button>
                  </div>
                  <blockquote className={`sr-quote sev-${severity}`}>
                    {result.highlight}
                  </blockquote>
                </div>
              )}

              {problem && result.rule && (
                <div className="sr-block">
                  <span className="sr-label">Policy</span>
                  <p className="sr-rule">{result.rule}</p>
                </div>
              )}

              {problem && rewrite.state === "ready" && (
                <div className="sr-block sr-rewrite">
                  <div className="sr-block-head">
                    <span className="sr-label">Suggested rewrite</span>
                    <button
                      type="button"
                      className="sr-link"
                      onMouseDown={keep}
                      onClick={copyRewrite}>
                      <IconCopy />
                      {copied ? "Copied" : "Copy"}
                    </button>
                  </div>
                  <div className="sr-rewrite-text">{rewrite.text}</div>
                </div>
              )}

              {problem && rewrite.state === "error" && (
                <p className="sr-error">{rewrite.message}</p>
              )}
            </div>

            {problem && (
              <footer className="sr-actions">
                {rewrite.state === "ready" ? (
                  <>
                    <button
                      type="button"
                      className="sr-btn sr-btn-primary"
                      onMouseDown={keep}
                      onClick={applyRewrite}>
                      Replace my text
                    </button>
                    <button
                      type="button"
                      className="sr-btn sr-btn-ghost"
                      onMouseDown={keep}
                      onClick={() => setRewrite({ state: "idle" })}>
                      Discard
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="sr-btn sr-btn-primary"
                      onMouseDown={keep}
                      onClick={requestRewrite}
                      disabled={rewrite.state === "loading"}>
                      {rewrite.state === "loading" ? (
                        <>
                          <svg className="sr-spinner sr-spinner-sm" viewBox="0 0 20 20">
                            <circle cx="10" cy="10" r="7" className="sr-spinner-track" />
                            <circle cx="10" cy="10" r="7" className="sr-spinner-arc" />
                          </svg>
                          Drafting rewrite
                        </>
                      ) : (
                        <>
                          <IconPen />
                          {rewrite.state === "error" ? "Try rewrite again" : "Suggest rewrite"}
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      className="sr-btn sr-btn-ghost"
                      onMouseDown={keep}
                      onClick={collapse}>
                      Dismiss
                    </button>
                  </>
                )}
              </footer>
            )}

            {state === "unavailable" && (
              <footer className="sr-actions">
                {signIn ? (
                  <button
                    type="button"
                    className="sr-btn sr-btn-primary"
                    onMouseDown={keep}
                    onClick={openDashboard}>
                    Sign in to SafeRail
                  </button>
                ) : (
                  <button
                    type="button"
                    className="sr-btn sr-btn-secondary"
                    onMouseDown={keep}
                    onClick={recheck}>
                    <IconRefresh />
                    Retry
                  </button>
                )}
              </footer>
            )}
          </div>
        </div>

        <div className="sr-progress" aria-hidden="true">
          <span />
        </div>
      </section>
    </div>
  )
}

export default ComplianceWidget

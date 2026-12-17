import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode
} from "react"
import { createPortal } from "react-dom"

import { IconAlert, IconCheck, IconX } from "../icons"

/**
 * Keeps an element mounted long enough to play its exit transition.
 * `shown` flips one frame after mount so the enter transition runs from the start state.
 */
export function usePresence(open: boolean, exitMs = 220) {
  const [mounted, setMounted] = useState(open)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (open) {
      setMounted(true)
      const r = requestAnimationFrame(() =>
        requestAnimationFrame(() => setShown(true))
      )
      return () => cancelAnimationFrame(r)
    }
    setShown(false)
    const t = setTimeout(() => setMounted(false), exitMs)
    return () => clearTimeout(t)
  }, [open, exitMs])
  return { mounted, shown }
}

const useEscape = (active: boolean, onEscape: () => void) => {
  useEffect(() => {
    if (!active) return
    const on = (e: KeyboardEvent) => e.key === "Escape" && onEscape()
    window.addEventListener("keydown", on)
    return () => window.removeEventListener("keydown", on)
  }, [active, onEscape])
}

/* ---------------- Drawer ---------------- */

export function Drawer({
  open,
  onClose,
  title,
  description,
  children,
  footer
}: {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children: ReactNode
  footer?: ReactNode
}) {
  const { mounted, shown } = usePresence(open, 260)
  const panel = useRef<HTMLDivElement>(null)
  useEscape(open, onClose)

  useEffect(() => {
    if (!shown) return
    const first = panel.current?.querySelector<HTMLElement>(
      "input, textarea, select, button:not(.drawer-close)"
    )
    first?.focus({ preventScroll: true })
  }, [shown])

  if (!mounted) return null
  return createPortal(
    <div className="overlay" data-shown={shown}>
      <div className="scrim" onClick={onClose} />
      <aside
        ref={panel}
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-label={title}>
        <header className="drawer-head">
          <div>
            <h2 className="drawer-title">{title}</h2>
            {description && <p className="drawer-desc">{description}</p>}
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon btn-sm drawer-close"
            onClick={onClose}
            aria-label="Close">
            <IconX />
          </button>
        </header>
        <div className="drawer-body">{children}</div>
        {footer && <footer className="drawer-foot">{footer}</footer>}
      </aside>
    </div>,
    document.body
  )
}

/* ---------------- Confirm dialog ---------------- */

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  danger,
  busy,
  onConfirm,
  onCancel
}: {
  open: boolean
  title: string
  body: ReactNode
  confirmLabel: string
  danger?: boolean
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const { mounted, shown } = usePresence(open, 180)
  const cancelRef = useRef<HTMLButtonElement>(null)
  useEscape(open, onCancel)
  useEffect(() => {
    if (shown) cancelRef.current?.focus()
  }, [shown])

  if (!mounted) return null
  return createPortal(
    <div className="overlay overlay-center" data-shown={shown}>
      <div className="scrim" onClick={onCancel} />
      <div className="dialog" role="alertdialog" aria-modal="true" aria-label={title}>
        <h2 className="dialog-title">{title}</h2>
        <div className="dialog-body">{body}</div>
        <div className="dialog-actions">
          <button ref={cancelRef} type="button" className="btn btn-secondary" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className={`btn ${danger ? "btn-danger-solid" : "btn-primary"}`}
            onClick={onConfirm}
            disabled={busy}>
            {busy ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

/* ---------------- Toasts ---------------- */

type Toast = { id: number; tone: "ok" | "error"; text: string; leaving?: boolean }
const ToastCtx = createContext<(tone: Toast["tone"], text: string) => void>(() => {})

export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const seq = useRef(0)

  const dismiss = useCallback((id: number) => {
    setToasts((t) => t.map((x) => (x.id === id ? { ...x, leaving: true } : x)))
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 200)
  }, [])

  const push = useCallback(
    (tone: Toast["tone"], text: string) => {
      const id = ++seq.current
      setToasts((t) => [...t.slice(-3), { id, tone, text }])
      setTimeout(() => dismiss(id), tone === "error" ? 6000 : 3200)
    },
    [dismiss]
  )

  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="region" aria-label="Notifications" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.tone}`} data-leaving={!!t.leaving}>
            <span className="toast-icon">{t.tone === "ok" ? <IconCheck /> : <IconAlert />}</span>
            <span className="toast-text">{t.text}</span>
            <button
              type="button"
              className="toast-close"
              onClick={() => dismiss(t.id)}
              aria-label="Dismiss">
              <IconX />
            </button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

/* ---------------- Small building blocks ---------------- */

export function PageHeader({
  title,
  description,
  actions
}: {
  title: string
  description?: string
  actions?: ReactNode
}) {
  return (
    <div className="page-head">
      <div>
        <h1 className="page-title">{title}</h1>
        {description && <p className="page-desc">{description}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  )
}

export function Card({
  title,
  description,
  actions,
  children,
  flush,
  className = ""
}: {
  title?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
  flush?: boolean
  className?: string
}) {
  return (
    <section className={`panel card ${className}`}>
      {(title || actions) && (
        <header className="card-head">
          <div>
            {title && <h2 className="card-title">{title}</h2>}
            {description && <p className="card-desc">{description}</p>}
          </div>
          {actions && <div className="card-actions">{actions}</div>}
        </header>
      )}
      <div className={flush ? "card-body-flush" : "card-body"}>{children}</div>
    </section>
  )
}

export function EmptyState({
  icon,
  title,
  body,
  action
}: {
  icon: ReactNode
  title: string
  body?: string
  action?: ReactNode
}) {
  return (
    <div className="empty">
      <span className="empty-icon">{icon}</span>
      <div className="empty-title">{title}</div>
      {body && <p className="empty-body">{body}</p>}
      {action && <div className="empty-action">{action}</div>}
    </div>
  )
}

export function SkeletonRows({ rows = 4, cols = 3 }: { rows?: number; cols?: number }) {
  return (
    <div className="skeleton-rows" aria-hidden="true">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="skeleton-row">
          {Array.from({ length: cols }).map((__, c) => (
            <span
              key={c}
              className="skeleton"
              style={{ width: `${[42, 26, 18, 14][c % 4] + ((r * 7) % 12)}%` }}
            />
          ))}
        </div>
      ))}
    </div>
  )
}

export function SeverityBadge({ violation }: { violation: boolean }) {
  return violation ? (
    <span className="badge badge-crit">
      <span className="dot" />
      Violation
    </span>
  ) : (
    <span className="badge badge-warn">
      <span className="dot" />
      Warning
    </span>
  )
}

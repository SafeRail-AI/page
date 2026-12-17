import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"

import { useStorage } from "@plasmohq/storage/hook"

import "../styles/tokens.css"
import "../styles/console.css"

import { IncidentsView, OverviewView } from "../components/console/ActivityViews"
import { DataProtectionView, PeopleView, PoliciesView } from "../components/console/AdminViews"
import {
  api,
  formatRelative,
  type Analytics,
  type Employee,
  type Rule,
  type Settings
} from "../components/console/data"
import { Login } from "../components/console/Login"
import { ToastProvider, useToast } from "../components/console/primitives"
import { Segmented } from "../components/controls"
import {
  IconActivity,
  IconGrid,
  IconLock,
  IconLogout,
  IconMonitor,
  IconMoon,
  IconRefresh,
  IconScale,
  IconSun,
  IconUsers,
  Mark
} from "../components/icons"
import { DEFAULT_HOST, KEYS, type SessionUser, type ThemePref } from "../lib/constants"
import { useResolvedTheme } from "../lib/theme"

type View = "overview" | "incidents" | "policies" | "people" | "protection"

const NAV: { id: View; label: string; icon: ReactNode; admin?: boolean }[] = [
  { id: "overview", label: "Overview", icon: <IconGrid /> },
  { id: "incidents", label: "Incidents", icon: <IconActivity /> },
  { id: "policies", label: "Policies", icon: <IconScale />, admin: true },
  { id: "people", label: "People", icon: <IconUsers />, admin: true },
  { id: "protection", label: "Data protection", icon: <IconLock />, admin: true }
]

const REFRESH_MS = 30_000

const EMPTY_ANALYTICS: Analytics = { scanned: 0, warning: 0, violation: 0, confidential: 0 }
const EMPTY_SETTINGS: Settings = {
  unsafeDomains: "",
  complianceRules: "",
  deniedEntities: [],
  rules: [],
  employees: []
}

const initials = (u: SessionUser) =>
  (u.name || u.email || "U")
    .split(/[\s.@_-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]!.toUpperCase())
    .join("")

function Console({ user, onSignOut }: { user: SessionUser; onSignOut: () => void }) {
  const toast = useToast()
  const { pref, setPref } = useResolvedTheme()
  const isAdmin = !!user.isAdmin

  const [view, setView] = useState<View>(() => {
    const h = location.hash.replace("#", "") as View
    return NAV.some((n) => n.id === h && (!n.admin || isAdmin)) ? h : "overview"
  })
  const [analytics, setAnalytics] = useState<Analytics>(EMPTY_ANALYTICS)
  const [settings, setSettings] = useState<Settings>(EMPTY_SETTINGS)
  const [loadingA, setLoadingA] = useState(true)
  const [loadingS, setLoadingS] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [updatedAt, setUpdatedAt] = useState(0)
  const [, tick] = useState(0)

  const go = (v: View) => {
    setView(v)
    history.replaceState(null, "", `#${v}`)
    document.querySelector(".main")?.scrollTo({ top: 0 })
  }

  /* ---------- data ---------- */

  const loadAnalytics = useCallback(async () => {
    try {
      const data = await api<Analytics>("/api/analytics", { token: user.token })
      setAnalytics({ ...EMPTY_ANALYTICS, ...data })
      setUpdatedAt(Date.now())
    } catch (e: any) {
      if (/unauthori[sz]ed/i.test(e.message)) {
        toast("error", "Your session has expired. Sign in again.")
        onSignOut()
        return
      }
      console.error("Analytics load error:", e)
    } finally {
      setLoadingA(false)
    }
  }, [user.token, toast, onSignOut])

  const loadSettings = useCallback(async () => {
    try {
      const d = await api("/api/config/settings")
      setSettings({
        unsafeDomains: d.unsafe_domains || "",
        complianceRules: d.compliance_rules || "",
        deniedEntities: d.denied_entities || [],
        rules: d.rules_list || [],
        employees: d.employees || []
      })
    } catch (e) {
      console.error("Config load error:", e)
    } finally {
      setLoadingS(false)
    }
  }, [])

  const refresh = async () => {
    setRefreshing(true)
    await Promise.all([loadAnalytics(), loadSettings()])
    setRefreshing(false)
  }

  useEffect(() => {
    loadAnalytics()
    loadSettings()
  }, [loadAnalytics, loadSettings])

  // Live: poll while the tab is visible, and refresh as soon as it becomes visible again.
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") loadAnalytics()
      tick((n) => n + 1)
    }, REFRESH_MS)
    const onVis = () => document.visibilityState === "visible" && loadAnalytics()
    document.addEventListener("visibilitychange", onVis)
    return () => {
      clearInterval(id)
      document.removeEventListener("visibilitychange", onVis)
    }
  }, [loadAnalytics])

  /** Persists configuration exactly as the original dashboard did (one POST with every field). */
  const save = async (patch: Partial<Settings>, message: string) => {
    const next = { ...settings, ...patch }
    try {
      await api("/api/config/settings", {
        method: "POST",
        token: user.token,
        body: JSON.stringify({
          unsafe_domains: next.unsafeDomains,
          compliance_rules: next.complianceRules,
          denied_entities: next.deniedEntities,
          rules_list: next.rules,
          // The backend force-sets isAdmin=false on every employee it receives,
          // so administrators are never sent back (that would demote them).
          employees: next.employees.filter((e) => !e.isAdmin)
        })
      })
      setSettings(next)
      toast("ok", message)
      loadSettings()
      return true
    } catch (e: any) {
      toast("error", `Couldn't save: ${e.message}`)
      return false
    }
  }

  /* ---------- layout ---------- */

  const nav = NAV.filter((n) => !n.admin || isAdmin)
  const navIndex = Math.max(0, nav.findIndex((n) => n.id === view))
  const activePolicies = loadingS
    ? null
    : settings.rules.filter((r) => r.status !== "inactive").length

  let content: ReactNode
  switch (view) {
    case "incidents":
      content = <IncidentsView analytics={analytics} loading={loadingA} isAdmin={isAdmin} />
      break
    case "policies":
      content = (
        <PoliciesView
          rules={settings.rules}
          loading={loadingS}
          onSaveRules={(rules: Rule[], msg) => save({ rules }, msg)}
        />
      )
      break
    case "people":
      content = (
        <PeopleView
          employees={settings.employees}
          loading={loadingS}
          onSaveEmployees={(employees: Employee[], msg) => save({ employees }, msg)}
        />
      )
      break
    case "protection":
      content = (
        <DataProtectionView
          unsafeDomains={settings.unsafeDomains}
          deniedEntities={settings.deniedEntities}
          loading={loadingS}
          onSave={(unsafeDomains, deniedEntities) =>
            save({ unsafeDomains, deniedEntities }, "Data protection settings saved")
          }
        />
      )
      break
    default:
      content = (
        <OverviewView
          analytics={analytics}
          loading={loadingA}
          isAdmin={isAdmin}
          activePolicies={activePolicies}
          onViewAll={() => go("incidents")}
        />
      )
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="sb-brand">
          <span className="sb-mark">
            <Mark size={22} />
          </span>
          <span className="sb-name">SafeRail</span>
          <span className="sb-env">{isAdmin ? "Admin" : "Employee"}</span>
        </div>

        <nav className="sb-nav" aria-label="Sections">
          <span
            className="sb-indicator"
            style={{ transform: `translateY(${navIndex * 34}px)` }}
            aria-hidden="true"
          />
          {nav.map((n) => (
            <button
              key={n.id}
              type="button"
              className="sb-item"
              aria-current={view === n.id ? "page" : undefined}
              onClick={() => go(n.id)}>
              {n.icon}
              <span>{n.id === "incidents" && !isAdmin ? "My activity" : n.label}</span>
            </button>
          ))}
        </nav>

        <div className="sb-bottom">
          <div className="sb-theme">
            <Segmented<ThemePref>
              ariaLabel="Appearance"
              value={pref}
              onChange={(v) => setPref(v)}
              options={[
                { value: "system", label: <IconMonitor className="seg-icon" />, title: "System" },
                { value: "light", label: <IconSun className="seg-icon" />, title: "Light" },
                { value: "dark", label: <IconMoon className="seg-icon" />, title: "Dark" }
              ]}
            />
          </div>
          <div className="sb-user">
            <span className="avatar">{initials(user)}</span>
            <div className="sb-user-text">
              <div className="sb-user-name">{user.name || user.email}</div>
              <div className="sb-user-mail">{user.email}</div>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-icon btn-sm"
              onClick={onSignOut}
              title="Sign out"
              aria-label="Sign out">
              <IconLogout />
            </button>
          </div>
        </div>
      </aside>

      <div className="main">
        <div className="topbar">
          <div className="topbar-live" title="Activity refreshes every 30 seconds">
            <span className="live-dot" />
            Live
            <span className="topbar-updated">
              {updatedAt ? `Updated ${formatRelative(new Date(updatedAt))}` : "Connecting…"}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={refresh}
            disabled={refreshing}>
            <IconRefresh className={refreshing ? "spin" : ""} />
            Refresh
          </button>
        </div>
        <div className="content" key={view}>
          {content}
        </div>
      </div>
    </div>
  )
}

export default function Dashboard() {
  const { resolved } = useResolvedTheme()
  const [user, setUser] = useStorage<SessionUser | null>(KEYS.user, null)
  const [baseHost] = useStorage(KEYS.baseHost, DEFAULT_HOST)
  const [ready, setReady] = useState(false)
  const first = useRef(true)

  useEffect(() => {
    document.documentElement.dataset.theme = resolved
    document.title = "SafeRail Console"
  }, [resolved])

  // useStorage starts with the default value; give it a beat to hydrate so a
  // signed-in user doesn't see the login form flash.
  useEffect(() => {
    if (!first.current) return
    first.current = false
    const t = setTimeout(() => setReady(true), 120)
    return () => clearTimeout(t)
  }, [])
  useEffect(() => {
    if (user) setReady(true)
  }, [user])

  const signOut = useCallback(() => setUser(null), [setUser])

  return (
    <ToastProvider>
      {!ready ? null : user ? (
        <Console user={user} onSignOut={signOut} />
      ) : (
        <Login host={baseHost || DEFAULT_HOST} onSignedIn={(u) => setUser(u)} />
      )}
    </ToastProvider>
  )
}

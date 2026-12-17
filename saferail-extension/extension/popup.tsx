import { useCallback, useEffect, useState } from "react"

import { useStorage } from "@plasmohq/storage/hook"

import "./styles/tokens.css"
import "./styles/popup.css"

import { Segmented, Switch } from "./components/controls"
import {
  IconChevronRight,
  IconExternal,
  IconGlobe,
  IconLock,
  IconMonitor,
  IconMoon,
  IconSun,
  Mark
} from "./components/icons"
import {
  DEFAULT_HOST,
  HOST_PRESETS,
  KEYS,
  LOCAL_HOST,
  normalizeHost,
  type SessionUser,
  type ThemePref
} from "./lib/constants"
import { useResolvedTheme } from "./lib/theme"
import { getBackendUrl } from "./utils/api"

type Health = "checking" | "online" | "offline"
type SiteInfo = { host: string; supported: boolean }

const VERSION = chrome.runtime?.getManifest?.().version ?? ""

const initials = (u: SessionUser) =>
  (u.name || u.email || "U")
    .split(/[\s.@_-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]!.toUpperCase())
    .join("")

function useBackendHealth(baseHost: string | undefined) {
  const [health, setHealth] = useState<Health>("checking")
  const check = useCallback(async () => {
    setHealth("checking")
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 4000)
    try {
      const res = await fetch(await getBackendUrl("/"), { signal: ctrl.signal })
      setHealth(res.ok ? "online" : "offline")
    } catch {
      setHealth("offline")
    } finally {
      clearTimeout(t)
    }
  }, [])
  useEffect(() => {
    check()
  }, [baseHost, check])
  return { health, recheck: check }
}

function useActiveSite() {
  const [site, setSite] = useState<SiteInfo | null>(null)
  useEffect(() => {
    if (!chrome.tabs) return
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      try {
        const url = new URL(tabs[0]?.url || "")
        const supported = url.protocol === "http:" || url.protocol === "https:"
        setSite({ host: normalizeHost(url.hostname), supported })
      } catch {
        setSite({ host: "", supported: false })
      }
    })
  }, [])
  return site
}

function IndexPopup() {
  const { pref, setPref, resolved } = useResolvedTheme()
  const [modelType, setModelType] = useStorage(KEYS.modelType, "gemini")
  const [baseHost, setBaseHost] = useStorage(KEYS.baseHost, DEFAULT_HOST)
  const [presidioEndpoint, setPresidioEndpoint] = useStorage(
    KEYS.presidioEndpoint,
    `${DEFAULT_HOST}/analyze`
  )
  const [enabled, setEnabled] = useStorage<boolean>(KEYS.protectionEnabled, true)
  const [pausedHosts, setPausedHosts] = useStorage<string[]>(KEYS.pausedHosts, [])
  const [user] = useStorage<SessionUser | null>(KEYS.user, null)

  const [hostDraft, setHostDraft] = useState("")
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [presetOverride, setPresetOverride] = useState<string | null>(null)

  const site = useActiveSite()
  const { health, recheck } = useBackendHealth(baseHost)

  useEffect(() => {
    document.documentElement.dataset.theme = resolved
  }, [resolved])

  useEffect(() => {
    setHostDraft(baseHost || DEFAULT_HOST)
  }, [baseHost])

  const host = baseHost || DEFAULT_HOST
  const preset =
    presetOverride ??
    (host === DEFAULT_HOST ? "cloud" : host === LOCAL_HOST ? "local" : "custom")

  const commitHost = async (value: string) => {
    const next = value.trim().replace(/\/$/, "")
    if (!next || next === baseHost) return
    await setBaseHost(next)
    setPresetOverride(null)
    // Keep the PII endpoint pointed at the same backend, as before.
    setPresidioEndpoint(await getBackendUrl("/analyze"))
  }

  const choosePreset = (id: string) => {
    const p = HOST_PRESETS.find((x) => x.id === id)
    if (!p) return
    if (p.id === "custom") {
      setPresetOverride("custom")
      requestAnimationFrame(() =>
        (document.getElementById("host-input") as HTMLInputElement | null)?.select()
      )
      return
    }
    setPresetOverride(null)
    commitHost(p.value)
  }

  const paused = !!site?.host && (pausedHosts || []).includes(site.host)
  const togglePauseSite = () => {
    if (!site?.host) return
    const list = pausedHosts || []
    setPausedHosts(paused ? list.filter((h) => h !== site.host) : [...list, site.host])
  }

  const openConsole = () =>
    chrome.tabs.create({ url: chrome.runtime.getURL("tabs/dashboard.html") })

  const protectedHere = enabled !== false && !paused && !!site?.supported
  const siteBadge = !site
    ? null
    : !site.supported
      ? { tone: "", label: "Not applicable" }
      : enabled === false
        ? { tone: "", label: "Off" }
        : paused
          ? { tone: "badge-warn", label: "Paused" }
          : { tone: "badge-ok", label: "Protected" }

  return (
    <main className="popup">
      <header className="pp-header">
        <div className="pp-brand">
          <span className="pp-mark">
            <Mark size={22} />
          </span>
          <div>
            <div className="pp-name">SafeRail</div>
            <div className="pp-sub">Compliance guard</div>
          </div>
        </div>
        <button
          type="button"
          className={`pp-health is-${health}`}
          onClick={recheck}
          title="Backend connection. Click to test again.">
          <span className="pp-health-dot" />
          {health === "checking" ? "Connecting" : health === "online" ? "Connected" : "Offline"}
        </button>
      </header>

      <section className="pp-section">
        <div className="pp-row">
          <div className="pp-row-text">
            <div className="pp-row-title">Real-time protection</div>
            <div className="pp-row-sub">
              {enabled !== false
                ? "Text is checked against policy as you type."
                : "Checks are paused on every site."}
            </div>
          </div>
          <Switch
            checked={enabled !== false}
            onChange={(v) => setEnabled(v)}
            label="Real-time protection"
          />
        </div>

        <div className={`pp-site ${protectedHere ? "is-on" : ""}`}>
          <span className="pp-site-icon">
            <IconGlobe />
          </span>
          <div className="pp-site-text">
            <div className="pp-site-host" title={site?.host}>
              {site?.host || "This page"}
            </div>
            {siteBadge && (
              <span className={`badge ${siteBadge.tone}`}>
                <span className="dot" />
                {siteBadge.label}
              </span>
            )}
          </div>
          {site?.supported && enabled !== false && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={togglePauseSite}>
              {paused ? "Resume" : "Pause here"}
            </button>
          )}
        </div>
      </section>

      <section className="pp-section">
        {user ? (
          <div className="pp-account">
            <span className="pp-avatar" aria-hidden="true">
              {initials(user)}
            </span>
            <div className="pp-account-text">
              <div className="pp-account-name">{user.name || user.email}</div>
              <div className="pp-account-role">
                {user.isAdmin ? "Administrator" : user.role || "Employee"}
                {user.name && <span> · {user.email}</span>}
              </div>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={openConsole}>
              Console
              <IconExternal />
            </button>
          </div>
        ) : (
          <div className="pp-signin">
            <div className="pp-signin-icon">
              <IconLock />
            </div>
            <div className="pp-signin-text">
              <div className="pp-row-title">Sign in required</div>
              <div className="pp-row-sub">Checks run only for signed-in employees.</div>
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={openConsole}>
              Sign in
            </button>
          </div>
        )}
      </section>

      <section className="pp-section pp-settings">
        <div className="pp-setting">
          <span className="label">Analysis model</span>
          <Segmented
            ariaLabel="Analysis model"
            value={modelType || "gemini"}
            onChange={(v) => setModelType(v)}
            options={[
              { value: "gemini", label: "Gemini" },
              { value: "llama", label: "Llama" }
            ]}
          />
        </div>

        <div className="pp-setting">
          <span className="label">Appearance</span>
          <Segmented<ThemePref>
            ariaLabel="Appearance"
            value={pref}
            onChange={(v) => setPref(v)}
            options={[
              { value: "system", label: <IconMonitor className="pp-seg-icon" />, title: "System" },
              { value: "light", label: <IconSun className="pp-seg-icon" />, title: "Light" },
              { value: "dark", label: <IconMoon className="pp-seg-icon" />, title: "Dark" }
            ]}
          />
        </div>

        <div className="pp-setting pp-setting-stack">
          <div className="pp-setting-head">
            <span className="label">Backend</span>
            <div className="pp-preset">
              <Segmented
                ariaLabel="Backend preset"
                value={preset}
                onChange={choosePreset}
                options={HOST_PRESETS.map((p) => ({ value: p.id, label: p.label }))}
              />
            </div>
          </div>
          <input
            id="host-input"
            className="input mono"
            value={hostDraft}
            spellCheck={false}
            onChange={(e) => setHostDraft(e.target.value)}
            onBlur={() => commitHost(hostDraft)}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            placeholder="https://saferail.company.com"
            aria-label="Backend URL"
          />
        </div>

        <button
          type="button"
          className="pp-disclosure"
          aria-expanded={showAdvanced}
          onClick={() => setShowAdvanced((s) => !s)}>
          <IconChevronRight className="pp-disclosure-icon" />
          Advanced
        </button>
        <div className="collapse" data-open={showAdvanced}>
          <div className="collapse-inner">
            <div className="field pp-advanced">
              <label className="label" htmlFor="presidio">
                PII analyzer endpoint
              </label>
              <input
                id="presidio"
                className="input mono"
                spellCheck={false}
                value={presidioEndpoint || ""}
                onChange={(e) => setPresidioEndpoint(e.target.value)}
              />
              <span className="hint">Presidio service used for personal-data detection.</span>
            </div>
          </div>
        </div>
      </section>

      <footer className="pp-footer">
        <span>v{VERSION}</span>
        <span className="pp-footer-mode">
          {enabled !== false ? <span className="live-dot" /> : <span className="dot" />}
          {enabled !== false ? "Real-time detection" : "Detection paused"}
        </span>
      </footer>
    </main>
  )
}

export default IndexPopup

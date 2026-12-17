/** Single source of truth for defaults shared by popup, dashboard, overlay and background. */
export const DEFAULT_HOST = "https://llm.saferail.io"
export const LOCAL_HOST = "http://localhost"
export const DEFAULT_PRESIDIO = `${DEFAULT_HOST}/analyze`

export const HOST_PRESETS = [
  { id: "cloud", label: "Cloud", value: DEFAULT_HOST },
  { id: "local", label: "Local", value: LOCAL_HOST },
  { id: "custom", label: "Custom", value: "" }
] as const

/** Storage keys. Kept identical to the pre-redesign keys so existing installs keep their settings. */
export const KEYS = {
  theme: "theme",
  modelType: "modelType",
  baseHost: "baseHost",
  presidioEndpoint: "presidioEndpoint",
  user: "adminUser",
  protectionEnabled: "protectionEnabled",
  pausedHosts: "pausedHosts"
} as const

export type ThemePref = "system" | "light" | "dark"
export type CheckStatus = "grey" | "green" | "warn" | "clear_warn" | "error"

export type SessionUser = {
  email: string
  token: string
  isAdmin?: boolean
  role?: string
  name?: string
}

export const normalizeHost = (host: string) =>
  host.trim().toLowerCase().replace(/^www\./, "")

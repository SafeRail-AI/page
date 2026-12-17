import { getBackendUrl } from "../../utils/api"

export type Incident = {
  id?: string
  user?: string
  email?: string
  rule?: string
  ruleType?: string
  type?: string
  severity?: "warning" | "violation" | string
  date?: string | number | Date
  createdAt?: any
  timestamp?: any
}

export type Analytics = {
  scanned: number
  warning: number
  violation: number
  confidential: number
  prevented?: number
  corrected?: number
  rewritten?: number
  rule_triggers?: Record<string, number>
  ruleTriggers?: Record<string, number>
  recent_incidents?: Incident[]
  recentIncidents?: Incident[]
  recent_activity?: Incident[]
  incidents?: Incident[]
}

export type Rule = {
  id: string
  title: string
  rule: string
  scope?: string
  externalOnly?: boolean
  status?: "active" | "inactive"
}

export type Employee = {
  name: string
  email: string
  role?: string
  isAdmin?: boolean
}

export type Settings = {
  unsafeDomains: string
  complianceRules: string
  deniedEntities: string[]
  rules: Rule[]
  employees: Employee[]
}

/** Groups the backend routes to dedicated models (`VALID_GROUPS` in server.py). */
export const GROUPS = [
  { value: "engineering", label: "Engineering" },
  { value: "finance", label: "Finance" },
  { value: "administrative", label: "Administrative" }
]

export const groupLabel = (v?: string) =>
  !v || v === "all"
    ? "All groups"
    : GROUPS.find((g) => g.value === v.toLowerCase())?.label ||
      v.charAt(0).toUpperCase() + v.slice(1)

export const PII_TYPES: { id: string; label: string; hint: string }[] = [
  { id: "PERSON", label: "Person names", hint: "Full or partial names" },
  { id: "EMAIL_ADDRESS", label: "Email addresses", hint: "Personal and work email" },
  { id: "PHONE_NUMBER", label: "Phone numbers", hint: "Any national format" },
  { id: "LOCATION", label: "Locations", hint: "Addresses, cities, countries" },
  { id: "IP_ADDRESS", label: "IP addresses", hint: "IPv4 and IPv6" },
  { id: "CREDIT_CARD", label: "Card numbers", hint: "Payment card PANs" },
  { id: "CRYPTO", label: "Crypto wallets", hint: "Wallet addresses" },
  { id: "US_SSN", label: "US SSN", hint: "Social security numbers" },
  { id: "IBAN_CODE", label: "IBAN", hint: "International bank accounts" },
  { id: "DATE_TIME", label: "Dates and times", hint: "Often noisy; commonly ignored" },
  { id: "NAME", label: "Names (generic)", hint: "Generic name recogniser" }
]

export class ApiError extends Error {}

/** fetch + JSON + uniform error messages. */
export async function api<T = any>(
  path: string,
  init: RequestInit & { token?: string } = {}
): Promise<T> {
  const { token, headers, ...rest } = init
  const res = await fetch(await getBackendUrl(path), {
    ...rest,
    headers: {
      ...(rest.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers || {})
    }
  })
  let data: any = null
  if (res.headers.get("content-type")?.includes("application/json")) {
    data = await res.json()
  }
  if (!res.ok) {
    throw new ApiError((data && data.error) || `Server error ${res.status} ${res.statusText}`)
  }
  return data as T
}

export const toDate = (value: any): Date => {
  if (!value) return new Date(0)
  if (value instanceof Date) return value
  if (typeof value?.toDate === "function") return value.toDate()
  if (typeof value?.seconds === "number") return new Date(value.seconds * 1000)
  return new Date(value)
}

export const incidentDate = (i: Incident) => toDate(i.date || i.createdAt || i.timestamp)

export const formatDateTime = (d: Date) =>
  Number.isNaN(d.getTime()) || d.getTime() === 0
    ? "—"
    : new Intl.DateTimeFormat(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      }).format(d)

export const formatRelative = (d: Date, now = Date.now()) => {
  const t = d.getTime()
  if (!t || Number.isNaN(t)) return "—"
  const s = Math.round((now - t) / 1000)
  if (s < 45) return "just now"
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  const days = Math.round(h / 24)
  if (days < 7) return `${days} d ago`
  return formatDateTime(d)
}

export const isViolation = (i: Incident) =>
  String(i.severity || i.type || "")
    .toLowerCase()
    .includes("violation")

export const incidentsOf = (a: Analytics): Incident[] =>
  (a.recent_incidents || a.recentIncidents || a.recent_activity || a.incidents || [])
    .slice()
    .sort((x, y) => incidentDate(y).getTime() - incidentDate(x).getTime())

export const ruleCounts = (a: Analytics) => {
  const src = a.rule_triggers || a.ruleTriggers || {}
  return Object.entries(src)
    .map(([label, value]) => ({ label, value: Number(value) || 0 }))
    .filter((r) => r.value > 0)
    .sort((x, y) => y.value - x.value)
}

export const nf = new Intl.NumberFormat()

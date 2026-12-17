import { Fragment, useMemo, useState } from "react"

import { Segmented } from "../controls"
import { IconActivity, IconChevronRight, IconSearch, IconShieldCheck } from "../icons"
import {
  formatDateTime,
  formatRelative,
  incidentDate,
  incidentsOf,
  isViolation,
  nf,
  ruleCounts,
  type Analytics,
  type Incident
} from "./data"
import { Card, EmptyState, PageHeader, SeverityBadge, SkeletonRows } from "./primitives"

/* ---------------- KPI tiles ---------------- */

type Tile = {
  label: string
  value: number | null
  sub?: string
  tone?: "warn" | "crit" | "ok"
}

function Kpis({ tiles }: { tiles: Tile[] }) {
  return (
    <div className="kpis" style={{ gridTemplateColumns: `repeat(${tiles.length}, minmax(0, 1fr))` }}>
      {tiles.map((t) => (
        <div key={t.label} className="panel kpi">
          <div className="kpi-label">
            {t.tone && <span className={`kpi-marker tone-${t.tone}`} aria-hidden="true" />}
            {t.label}
          </div>
          {t.value === null ? (
            <span className="skeleton kpi-skeleton" />
          ) : (
            <div className="kpi-value num" key={t.value}>
              {nf.format(t.value)}
            </div>
          )}
          {t.sub && <div className="kpi-sub">{t.sub}</div>}
        </div>
      ))}
    </div>
  )
}

/* ---------------- Rule breakdown: ranked single-hue bars ---------------- */

const MAX_RULE_ROWS = 7

function RuleBreakdown({ analytics, loading }: { analytics: Analytics; loading: boolean }) {
  const rows = useMemo(() => {
    const all = ruleCounts(analytics)
    if (all.length <= MAX_RULE_ROWS) return all
    const head = all.slice(0, MAX_RULE_ROWS - 1)
    const rest = all.slice(MAX_RULE_ROWS - 1).reduce((s, r) => s + r.value, 0)
    return [...head, { label: `${all.length - head.length} other policies`, value: rest }]
  }, [analytics])
  const total = rows.reduce((s, r) => s + r.value, 0)
  const max = rows[0]?.value || 1

  return (
    <Card
      title="Triggers by policy"
      description={total ? `${nf.format(total)} policy triggers recorded` : "Which policies fire most often"}>
      {loading && !rows.length ? (
        <SkeletonRows rows={4} cols={2} />
      ) : !rows.length ? (
        <EmptyState
          icon={<IconShieldCheck />}
          title="No policy triggers yet"
          body="Triggers appear here as employees are warned or blocked."
        />
      ) : (
        <ol className="bars">
          {rows.map((r, i) => {
            const pct = Math.round((r.value / total) * 100)
            return (
              <li key={r.label} className="bar-row" style={{ ["--i" as any]: i }}>
                <div className="bar-meta">
                  <span className="bar-label" title={r.label}>
                    {r.label}
                  </span>
                  <span className="bar-value num">
                    {nf.format(r.value)}
                    <span className="bar-pct">{pct}%</span>
                  </span>
                </div>
                <div className="bar-track">
                  <span className="bar-fill" style={{ ["--w" as any]: r.value / max }} />
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </Card>
  )
}

/* ---------------- Incident table ---------------- */

function IncidentTable({
  incidents,
  showUser,
  expandable,
  dense
}: {
  incidents: Incident[]
  showUser: boolean
  expandable?: boolean
  dense?: boolean
}) {
  const [open, setOpen] = useState<string | null>(null)
  const now = Date.now()
  const cols = showUser ? 4 : 3

  return (
    <table className={`table ${dense ? "table-dense" : ""}`}>
      <thead>
        <tr>
          <th style={{ width: 116 }}>Severity</th>
          <th>Policy</th>
          {showUser && <th style={{ width: "28%" }}>User</th>}
          <th style={{ width: 128 }} className="ta-right">
            When
          </th>
        </tr>
      </thead>
      <tbody>
        {incidents.map((inc, i) => {
          const key = inc.id || String(i)
          const d = incidentDate(inc)
          const isOpen = expandable && open === key
          return (
            <Fragment key={key}>
              <tr
                className={expandable ? "row-click" : ""}
                data-open={isOpen}
                onClick={expandable ? () => setOpen(isOpen ? null : key) : undefined}
                aria-expanded={expandable ? isOpen : undefined}>
                <td>
                  <SeverityBadge violation={isViolation(inc)} />
                </td>
                <td>
                  <div className="cell-strong cell-trunc" title={inc.rule || inc.ruleType}>
                    {inc.rule || inc.ruleType || "Compliance policy"}
                  </div>
                </td>
                {showUser && (
                  <td className="cell-muted cell-trunc">{inc.email || inc.user || "—"}</td>
                )}
                <td className="ta-right cell-muted num" title={formatDateTime(d)}>
                  <span className="when">
                    {formatRelative(d, now)}
                    {expandable && <IconChevronRight className="row-chevron" />}
                  </span>
                </td>
              </tr>
              {expandable && (
                <tr className="row-detail" aria-hidden={!isOpen}>
                  <td colSpan={cols}>
                    <div className="collapse" data-open={!!isOpen}>
                      <div className="collapse-inner">
                        <dl className="detail-grid">
                          <div className="detail-wide">
                            <dt>Policy</dt>
                            <dd>{inc.rule || inc.ruleType || "Unknown policy"}</dd>
                          </div>
                          <div>
                            <dt>User</dt>
                            <dd>{inc.email || inc.user || "—"}</dd>
                          </div>
                          <div>
                            <dt>Recorded</dt>
                            <dd className="num">{formatDateTime(d)}</dd>
                          </div>
                          <div>
                            <dt>Incident ID</dt>
                            <dd className="mono">{inc.id || "—"}</dd>
                          </div>
                        </dl>
                      </div>
                    </div>
                  </td>
                </tr>
              )}
            </Fragment>
          )
        })}
      </tbody>
    </table>
  )
}

/* ---------------- Overview ---------------- */

export function OverviewView({
  analytics,
  loading,
  isAdmin,
  activePolicies,
  onViewAll
}: {
  analytics: Analytics
  loading: boolean
  isAdmin: boolean
  activePolicies: number | null
  onViewAll: () => void
}) {
  const incidents = incidentsOf(analytics)
  const flagged = (analytics.warning || 0) + (analytics.violation || 0)
  const rewrites =
    analytics.prevented ?? analytics.corrected ?? analytics.rewritten ?? analytics.confidential ?? 0
  const v = (n: number) => (loading && !analytics.scanned && !flagged ? null : n)

  const tiles: Tile[] = isAdmin
    ? [
        {
          label: "Messages screened",
          value: v(analytics.scanned || 0),
          sub: analytics.scanned
            ? `${((flagged / analytics.scanned) * 100).toFixed(1)}% flagged`
            : "Across all employees"
        },
        { label: "Warnings", value: v(analytics.warning || 0), tone: "warn", sub: "Review suggested" },
        { label: "Violations", value: v(analytics.violation || 0), tone: "crit", sub: "Policy breached" },
        { label: "Compliant rewrites", value: v(rewrites), tone: "ok", sub: "Fixed before sending" }
      ]
    : [
        { label: "Warnings", value: v(analytics.warning || 0), tone: "warn", sub: "On your messages" },
        { label: "Violations", value: v(analytics.violation || 0), tone: "crit", sub: "On your messages" },
        {
          label: "Active policies",
          value: activePolicies,
          sub: "Applied to your text in real time"
        }
      ]

  return (
    <>
      <PageHeader
        title="Overview"
        description={
          isAdmin
            ? "Real-time compliance activity across your organization."
            : "Your compliance activity and the policies that apply to you."
        }
      />
      <Kpis tiles={tiles} />
      <div className="grid-2">
        <RuleBreakdown analytics={analytics} loading={loading} />
        <Card
          title="Recent incidents"
          description="Latest warnings and violations"
          actions={
            incidents.length > 0 && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={onViewAll}>
                View all
                <IconChevronRight />
              </button>
            )
          }
          flush>
          {loading && !incidents.length ? (
            <SkeletonRows rows={5} cols={3} />
          ) : incidents.length ? (
            <IncidentTable incidents={incidents.slice(0, 6)} showUser={isAdmin} dense />
          ) : (
            <EmptyState
              icon={<IconActivity />}
              title="No incidents"
              body="Nothing has been flagged yet. New incidents appear here within seconds."
            />
          )}
        </Card>
      </div>
    </>
  )
}

/* ---------------- Incidents ---------------- */

type Filter = "all" | "violation" | "warning"

export function IncidentsView({
  analytics,
  loading,
  isAdmin
}: {
  analytics: Analytics
  loading: boolean
  isAdmin: boolean
}) {
  const [filter, setFilter] = useState<Filter>("all")
  const [q, setQ] = useState("")
  const all = incidentsOf(analytics)
  const shown = all.filter((i) => {
    if (filter === "violation" && !isViolation(i)) return false
    if (filter === "warning" && isViolation(i)) return false
    if (!q.trim()) return true
    const hay = `${i.rule || ""} ${i.email || ""} ${i.user || ""} ${i.id || ""}`.toLowerCase()
    return hay.includes(q.trim().toLowerCase())
  })

  return (
    <>
      <PageHeader
        title={isAdmin ? "Incidents" : "My activity"}
        description={
          isAdmin
            ? "Every warning and violation raised by real-time detection."
            : "Warnings and violations raised on text you wrote."
        }
      />
      <section className="panel card">
        <div className="toolbar">
          <div className="toolbar-seg">
            <Segmented<Filter>
              ariaLabel="Filter by severity"
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: "All" },
                { value: "violation", label: "Violations" },
                { value: "warning", label: "Warnings" }
              ]}
            />
          </div>
          <label className="search">
            <IconSearch />
            <input
              className="input"
              placeholder={isAdmin ? "Search policy, user or ID" : "Search policy or ID"}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
        </div>
        {loading && !all.length ? (
          <SkeletonRows rows={6} cols={4} />
        ) : shown.length ? (
          <IncidentTable incidents={shown} showUser={isAdmin} expandable />
        ) : (
          <EmptyState
            icon={<IconActivity />}
            title={all.length ? "No matching incidents" : "No incidents"}
            body={
              all.length
                ? "Try a different filter or search term."
                : "Nothing has been flagged yet."
            }
          />
        )}
        {all.length > 0 && (
          <div className="table-foot">
            Showing {shown.length} of the {all.length} most recent incidents
          </div>
        )}
      </section>
    </>
  )
}

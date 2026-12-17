import { useEffect, useMemo, useState } from "react"

import { Segmented, Switch } from "../controls"
import { IconExternalUser, IconGlobe, IconPlus, IconScale, IconSearch, IconTrash, IconUsers, IconX } from "../icons"
import { GROUPS, PII_TYPES, groupLabel, type Employee, type Rule } from "./data"
import { Card, ConfirmDialog, Drawer, EmptyState, PageHeader, SkeletonRows } from "./primitives"

const initials = (s: string) =>
  s
    .split(/[\s.@_-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("")

/* ================================================================== */
/* Policies                                                            */
/* ================================================================== */

type RuleDraft = Omit<Rule, "id"> & { id?: string }

const blankRule = (): RuleDraft => ({
  title: "",
  rule: "",
  scope: "all",
  externalOnly: false,
  status: "active"
})

export function PoliciesView({
  rules,
  loading,
  onSaveRules
}: {
  rules: Rule[]
  loading: boolean
  onSaveRules: (next: Rule[], message: string) => Promise<boolean>
}) {
  const [draft, setDraft] = useState<RuleDraft | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [errors, setErrors] = useState<{ title?: string; rule?: string }>({})
  const [q, setQ] = useState("")

  const filtered = rules.filter((r) =>
    `${r.title} ${r.rule}`.toLowerCase().includes(q.trim().toLowerCase())
  )
  const active = rules.filter((r) => r.status !== "inactive").length

  const open = (r?: Rule) => {
    setErrors({})
    setDraft(r ? { ...blankRule(), ...r } : blankRule())
  }
  const close = () => !saving && setDraft(null)
  const set = <K extends keyof RuleDraft>(k: K, v: RuleDraft[K]) =>
    setDraft((d) => (d ? { ...d, [k]: v } : d))

  const save = async () => {
    if (!draft) return
    const e: typeof errors = {}
    if (!draft.title.trim()) e.title = "Give the policy a short name."
    if (!draft.rule.trim()) e.rule = "Describe what the policy should catch."
    setErrors(e)
    if (Object.keys(e).length) return

    const clean = { ...draft, title: draft.title.trim(), rule: draft.rule.trim() }
    const next: Rule[] = clean.id
      ? rules.map((r) => (r.id === clean.id ? ({ ...r, ...clean } as Rule) : r))
      : [...rules, { ...clean, id: Math.random().toString(36).slice(2, 9) } as Rule]

    setSaving(true)
    const ok = await onSaveRules(next, clean.id ? "Policy updated" : "Policy created")
    setSaving(false)
    if (ok) setDraft(null)
  }

  const remove = async () => {
    if (!draft?.id) return
    setSaving(true)
    const ok = await onSaveRules(
      rules.filter((r) => r.id !== draft.id),
      "Policy deleted"
    )
    setSaving(false)
    setConfirmDelete(false)
    if (ok) setDraft(null)
  }

  const toggleStatus = (r: Rule, on: boolean) =>
    onSaveRules(
      rules.map((x) => (x.id === r.id ? { ...x, status: on ? "active" : "inactive" } : x)),
      on ? `“${r.title}” activated` : `“${r.title}” deactivated`
    )

  return (
    <>
      <PageHeader
        title="Policies"
        description="Rules the detection engine evaluates against every message, in real time."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => open()}>
            <IconPlus />
            New policy
          </button>
        }
      />

      <section className="panel card">
        <div className="toolbar">
          <div className="toolbar-summary">
            <strong className="num">{active}</strong> active
            <span className="sep-dot" />
            <span className="num">{rules.length - active}</span> inactive
          </div>
          <label className="search">
            <IconSearch />
            <input
              className="input"
              placeholder="Search policies"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
        </div>

        {loading && !rules.length ? (
          <SkeletonRows rows={5} cols={4} />
        ) : !rules.length ? (
          <EmptyState
            icon={<IconScale />}
            title="No policies yet"
            body="Create your first policy to start flagging non-compliant messages."
            action={
              <button type="button" className="btn btn-primary btn-sm" onClick={() => open()}>
                <IconPlus />
                New policy
              </button>
            }
          />
        ) : !filtered.length ? (
          <EmptyState icon={<IconSearch />} title="No matching policies" />
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Policy</th>
                <th style={{ width: 150 }}>Scope</th>
                <th style={{ width: 150 }}>Recipients</th>
                <th style={{ width: 96 }} className="ta-right">
                  Active
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id} className="row-click" onClick={() => open(r)}>
                  <td>
                    <div className="cell-strong">{r.title || "Untitled policy"}</div>
                    <div className="cell-sub cell-clamp">{r.rule}</div>
                  </td>
                  <td>
                    <span className="badge">{groupLabel(r.scope)}</span>
                  </td>
                  <td className="cell-muted">
                    {r.externalOnly ? (
                      <span className="inline-icon">
                        <IconExternalUser />
                        External only
                      </span>
                    ) : (
                      "All recipients"
                    )}
                  </td>
                  <td className="ta-right" onClick={(e) => e.stopPropagation()}>
                    <Switch
                      checked={r.status !== "inactive"}
                      onChange={(v) => toggleStatus(r, v)}
                      label={`Policy ${r.title} active`}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <Drawer
        open={!!draft}
        onClose={close}
        title={draft?.id ? "Edit policy" : "New policy"}
        description="Written in plain language. The model reads it verbatim when evaluating text."
        footer={
          <>
            {draft?.id && (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => setConfirmDelete(true)}
                disabled={saving}>
                <IconTrash />
                Delete
              </button>
            )}
            <span className="spacer" />
            <button type="button" className="btn btn-secondary" onClick={close} disabled={saving}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
              {saving ? "Saving…" : draft?.id ? "Save changes" : "Create policy"}
            </button>
          </>
        }>
        {draft && (
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault()
              save()
            }}>
            <div className="field">
              <label className="label" htmlFor="rule-title">
                Name
              </label>
              <input
                id="rule-title"
                className="input"
                value={draft.title}
                aria-invalid={!!errors.title}
                onChange={(e) => set("title", e.target.value)}
                placeholder="e.g. Four-eye principle above EUR 5,000"
              />
              {errors.title && <span className="field-error">{errors.title}</span>}
            </div>

            <div className="field">
              <label className="label" htmlFor="rule-body">
                Policy
              </label>
              <textarea
                id="rule-body"
                className="textarea"
                rows={6}
                value={draft.rule}
                aria-invalid={!!errors.rule}
                onChange={(e) => set("rule", e.target.value)}
                placeholder="Flag messages that approve or commit to spend above EUR 5,000 without an authorised countersigner in cc."
              />
              {errors.rule ? (
                <span className="field-error">{errors.rule}</span>
              ) : (
                <span className="hint">Describe what to catch, not how to respond.</span>
              )}
            </div>

            <div className="field">
              <label className="label" htmlFor="rule-scope">
                Applies to
              </label>
              <select
                id="rule-scope"
                className="select"
                value={draft.scope || "all"}
                onChange={(e) => set("scope", e.target.value)}>
                <option value="all">All groups</option>
                {GROUPS.map((g) => (
                  <option key={g.value} value={g.value}>
                    {g.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="option-row">
              <div>
                <div className="label">External recipients only</div>
                <div className="hint">
                  Evaluate only when a recipient's domain differs from the sender's.
                </div>
              </div>
              <Switch
                checked={!!draft.externalOnly}
                onChange={(v) => set("externalOnly", v)}
                label="External recipients only"
              />
            </div>

            <div className="field">
              <span className="label">Status</span>
              <div style={{ width: 220 }}>
                <Segmented
                  ariaLabel="Status"
                  value={draft.status || "active"}
                  onChange={(v) => set("status", v as Rule["status"])}
                  options={[
                    { value: "active", label: "Active" },
                    { value: "inactive", label: "Inactive" }
                  ]}
                />
              </div>
            </div>
            <button type="submit" hidden />
          </form>
        )}
      </Drawer>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete this policy?"
        body={
          <>
            <strong>{draft?.title}</strong> will stop being evaluated immediately. Past incidents
            stay in the log.
          </>
        }
        confirmLabel="Delete policy"
        danger
        busy={saving}
        onConfirm={remove}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  )
}

/* ================================================================== */
/* People                                                              */
/* ================================================================== */

export function PeopleView({
  employees,
  loading,
  onSaveEmployees
}: {
  employees: Employee[]
  loading: boolean
  onSaveEmployees: (next: Employee[], message: string) => Promise<boolean>
}) {
  const [draft, setDraft] = useState<(Employee & { existing?: boolean }) | null>(null)
  const [errors, setErrors] = useState<{ name?: string; email?: string; role?: string }>({})
  const [saving, setSaving] = useState(false)
  const [q, setQ] = useState("")
  const [group, setGroup] = useState("any")

  const list = useMemo(
    () =>
      employees
        .filter((e) => group === "any" || (e.role || "").toLowerCase() === group)
        .filter((e) =>
          `${e.name} ${e.email} ${e.role}`.toLowerCase().includes(q.trim().toLowerCase())
        )
        .sort((a, b) => Number(!!b.isAdmin) - Number(!!a.isAdmin) || a.name.localeCompare(b.name)),
    [employees, q, group]
  )

  const open = (e?: Employee) => {
    setErrors({})
    setDraft(e ? { ...e, existing: true } : { name: "", email: "", role: "" })
  }

  const save = async () => {
    if (!draft) return
    const e: typeof errors = {}
    const email = draft.email.trim().toLowerCase()
    if (!draft.name.trim()) e.name = "Enter the employee's name."
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) e.email = "Enter a valid work email."
    else if (!draft.existing && employees.some((x) => x.email.toLowerCase() === email))
      e.email = "This person is already in the directory."
    if (!draft.role) e.role = "Choose a group."
    setErrors(e)
    if (Object.keys(e).length) return

    const person: Employee = { name: draft.name.trim(), email, role: draft.role, isAdmin: false }
    const next = draft.existing
      ? employees.map((x) => (x.email.toLowerCase() === email ? { ...x, ...person } : x))
      : [...employees, person]
    setSaving(true)
    const ok = await onSaveEmployees(next, draft.existing ? "Employee updated" : "Employee added")
    setSaving(false)
    if (ok) setDraft(null)
  }

  return (
    <>
      <PageHeader
        title="People"
        description="Employees covered by SafeRail and the policy group each one is evaluated under."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => open()}>
            <IconPlus />
            Add employee
          </button>
        }
      />
      <section className="panel card">
        <div className="toolbar">
          <div className="toolbar-seg toolbar-seg-wide">
            <Segmented
              ariaLabel="Filter by group"
              value={group}
              onChange={setGroup}
              options={[{ value: "any", label: "All" }, ...GROUPS]}
            />
          </div>
          <label className="search">
            <IconSearch />
            <input
              className="input"
              placeholder="Search name or email"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
        </div>
        {loading && !employees.length ? (
          <SkeletonRows rows={6} cols={3} />
        ) : !list.length ? (
          <EmptyState
            icon={<IconUsers />}
            title={employees.length ? "No matching people" : "No employees yet"}
            body={employees.length ? undefined : "Add employees to assign them to a policy group."}
          />
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th style={{ width: 180 }}>Group</th>
                <th style={{ width: 140 }}>Access</th>
              </tr>
            </thead>
            <tbody>
              {list.map((e) => (
                <tr
                  key={e.email}
                  className={e.isAdmin ? "" : "row-click"}
                  onClick={e.isAdmin ? undefined : () => open(e)}>
                  <td>
                    <div className="person">
                      <span className="avatar">{initials(e.name || e.email)}</span>
                      <div className="person-text">
                        <div className="cell-strong">{e.name || e.email}</div>
                        <div className="cell-sub">{e.email}</div>
                      </div>
                    </div>
                  </td>
                  <td>{e.role ? groupLabel(e.role) : <span className="cell-muted">Unassigned</span>}</td>
                  <td>
                    {e.isAdmin ? (
                      <span className="badge badge-accent">Administrator</span>
                    ) : (
                      <span className="cell-muted">Employee</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <Drawer
        open={!!draft}
        onClose={() => !saving && setDraft(null)}
        title={draft?.existing ? "Edit employee" : "Add employee"}
        description="The group decides which policies and model evaluate this person's text."
        footer={
          <>
            <span className="spacer" />
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setDraft(null)}
              disabled={saving}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
              {saving ? "Saving…" : draft?.existing ? "Save changes" : "Add employee"}
            </button>
          </>
        }>
        {draft && (
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault()
              save()
            }}>
            <div className="field">
              <label className="label" htmlFor="emp-name">
                Full name
              </label>
              <input
                id="emp-name"
                className="input"
                value={draft.name}
                aria-invalid={!!errors.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
              {errors.name && <span className="field-error">{errors.name}</span>}
            </div>
            <div className="field">
              <label className="label" htmlFor="emp-email">
                Work email
              </label>
              <input
                id="emp-email"
                className="input"
                type="email"
                value={draft.email}
                disabled={draft.existing}
                aria-invalid={!!errors.email}
                onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                placeholder="name@company.com"
              />
              {errors.email ? (
                <span className="field-error">{errors.email}</span>
              ) : (
                draft.existing && <span className="hint">Email is the account identifier.</span>
              )}
            </div>
            <div className="field">
              <label className="label" htmlFor="emp-group">
                Policy group
              </label>
              <select
                id="emp-group"
                className="select"
                value={(draft.role || "").toLowerCase()}
                aria-invalid={!!errors.role}
                onChange={(e) => setDraft({ ...draft, role: e.target.value })}>
                <option value="" disabled>
                  Choose a group
                </option>
                {GROUPS.map((g) => (
                  <option key={g.value} value={g.value}>
                    {g.label}
                  </option>
                ))}
              </select>
              {errors.role && <span className="field-error">{errors.role}</span>}
            </div>
            <button type="submit" hidden />
          </form>
        )}
      </Drawer>
    </>
  )
}

/* ================================================================== */
/* Data protection                                                     */
/* ================================================================== */

const parseDomains = (s: string) =>
  s
    .split(/\n|,/)
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean)

const cleanDomain = (raw: string) =>
  raw
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "")

export function DataProtectionView({
  unsafeDomains,
  deniedEntities,
  loading,
  onSave
}: {
  unsafeDomains: string
  deniedEntities: string[]
  loading: boolean
  onSave: (domains: string, denied: string[]) => Promise<boolean>
}) {
  const [domains, setDomains] = useState<string[]>([])
  const [denied, setDenied] = useState<string[]>([])
  const [input, setInput] = useState("")
  const [inputError, setInputError] = useState("")
  const [saving, setSaving] = useState(false)

  const reset = () => {
    setDomains(parseDomains(unsafeDomains))
    setDenied(deniedEntities)
  }
  useEffect(reset, [unsafeDomains, deniedEntities])

  const dirty =
    domains.join("\n") !== parseDomains(unsafeDomains).join("\n") ||
    [...denied].sort().join() !== [...deniedEntities].sort().join()

  const addDomain = () => {
    const d = cleanDomain(input)
    if (!d) return
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d)) {
      setInputError("Enter a domain like example.com")
      return
    }
    if (domains.includes(d)) {
      setInputError(`${d} is already on the list`)
      return
    }
    setDomains([...domains, d])
    setInput("")
    setInputError("")
  }

  const save = async () => {
    setSaving(true)
    await onSave(domains.join("\n"), denied)
    setSaving(false)
  }

  return (
    <>
      <PageHeader
        title="Data protection"
        description="Restricted destinations and the personal-data types the PII analyzer reports."
      />

      <div className="stack">
        <Card
          title="Restricted sites"
          description="Any text typed on these sites is flagged as a violation, whatever it says.">
          <div className="domain-add">
            <label className="search domain-input">
              <IconGlobe />
              <input
                className="input"
                placeholder="Add a domain, e.g. pastebin.com"
                value={input}
                aria-invalid={!!inputError}
                onChange={(e) => {
                  setInput(e.target.value)
                  setInputError("")
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault()
                    addDomain()
                  }
                }}
              />
            </label>
            <button type="button" className="btn btn-secondary" onClick={addDomain}>
              Add
            </button>
          </div>
          {inputError && <div className="field-error">{inputError}</div>}

          {loading && !domains.length ? (
            <SkeletonRows rows={2} cols={4} />
          ) : domains.length ? (
            <ul className="chips">
              {domains.map((d) => (
                <li key={d} className="chip">
                  <span className="mono">{d}</span>
                  <button
                    type="button"
                    className="chip-remove"
                    aria-label={`Remove ${d}`}
                    onClick={() => setDomains(domains.filter((x) => x !== d))}>
                    <IconX />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="hint chips-empty">No restricted sites. Employees can type anywhere.</p>
          )}
        </Card>

        <Card
          title="Personal data detection"
          description="Turn off a type to stop reporting it, for example when it causes noise in your workflows."
          flush>
          <ul className="entity-list">
            {PII_TYPES.map((t) => {
              const on = !denied.includes(t.id)
              return (
                <li key={t.id} className="entity">
                  <div className="entity-text">
                    <div className="entity-name">{t.label}</div>
                    <div className="entity-hint">
                      <span className="mono">{t.id}</span>
                      <span className="sep-dot" />
                      {t.hint}
                    </div>
                  </div>
                  <span className={`entity-state ${on ? "is-on" : ""}`}>
                    {on ? "Detected" : "Ignored"}
                  </span>
                  <Switch
                    checked={on}
                    label={`Detect ${t.label}`}
                    onChange={(v) =>
                      setDenied(v ? denied.filter((x) => x !== t.id) : [...denied, t.id])
                    }
                  />
                </li>
              )
            })}
          </ul>
        </Card>
      </div>

      <div className="savebar" data-shown={dirty} aria-hidden={!dirty}>
        <span>You have unsaved changes</span>
        <span className="spacer" />
        <button type="button" className="btn btn-ghost btn-sm" onClick={reset} disabled={saving}>
          Discard
        </button>
        <button type="button" className="btn btn-primary btn-sm" onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save changes"}
        </button>
      </div>
    </>
  )
}

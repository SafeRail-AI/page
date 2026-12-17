import type { ReactNode } from "react"

type Option<T extends string> = { value: T; label: ReactNode; title?: string }

/** Segmented control with a sliding thumb (transform only, so it stays on the compositor). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel
}: {
  value: T
  options: Option<T>[]
  onChange: (v: T) => void
  ariaLabel: string
}) {
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  )
  return (
    <div className="segmented" role="radiogroup" aria-label={ariaLabel}>
      <span
        className="segmented-thumb"
        style={{
          width: `calc((100% - 4px) / ${options.length})`,
          transform: `translateX(${index * 100}%)`
        }}
      />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          title={o.title}
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Switch({
  checked,
  onChange,
  label,
  disabled
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      className="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    />
  )
}

import { useLingui } from '@lingui/react/macro'
import { useId, useState, type ReactNode } from 'react'
import { FilterButton } from './table-tools'

/** The filter controls: always in view on a wide screen, behind a "Filters" button on a phone. */
export function FilterPanel({ count, children }: { count: number; children: ReactNode }) {
  const { t } = useLingui()
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 py-1 rx-only-sm">
        <FilterButton
          label={t`Filters`}
          value={String(count)}
          on={open || count > 0}
          phoneOnly
          expanded={open}
          controls={id}
          onClick={() => {
            setOpen(!open)
          }}
        />
      </div>
      <div
        id={id}
        className={`flex flex-wrap items-center gap-2 border-b border-line py-2.5 max-[640px]:mb-2 max-[640px]:rounded-2 max-[640px]:border max-[640px]:bg-sunken max-[640px]:p-3 ${open ? '' : 'rx-hide-sm'}`}
        data-filter-panel
      >
        {children}
      </div>
    </>
  )
}

/**
 * A text filter that is sent on Enter or when focus leaves it, so a half-typed value never reaches the address.
 * `check` returns an error message for a value that cannot be used.
 */
export function TextFilter({
  label,
  placeholder,
  value,
  check,
  normalise,
  onChange,
}: {
  label: string
  placeholder: string
  value: string | undefined
  check?: (value: string) => string | undefined
  normalise?: (value: string) => string
  onChange: (value: string | undefined) => void
}) {
  const id = useId()
  const [seen, setSeen] = useState(value)
  const [draft, setDraft] = useState(value ?? '')
  const [error, setError] = useState<string>()
  if (seen !== value) {
    setSeen(value)
    setDraft(value ?? '')
    setError(undefined)
  }
  const commit = () => {
    const text = draft.trim()
    if (text === '') {
      setError(undefined)
      if (value !== undefined) onChange(undefined)
      return
    }
    const problem = check?.(text)
    if (problem) {
      setError(problem)
      return
    }
    setError(undefined)
    const next = normalise ? normalise(text) : text
    if (next !== value) onChange(next)
  }
  const active = value !== undefined && value !== ''
  return (
    <div
      className={`inline-flex min-h-[var(--dh-ctl-h-sm)] flex-wrap items-center gap-x-2 gap-y-1 rounded-2 border px-2.5 py-1 text-[length:var(--dh-fs-sm)] max-[640px]:w-full ${
        active
          ? 'border-select bg-select-soft shadow-[inset_0_0_0_1px_var(--dh-select)]'
          : 'border-line-2 bg-surface'
      }`}
      role="group"
      aria-label={label}
    >
      <label htmlFor={id} className="whitespace-nowrap font-[var(--dh-w-ui)]">
        {label}
      </label>
      <input
        id={id}
        type="text"
        className="dh-input dh-input--sm min-w-0 flex-1 sm:w-[11.5rem] sm:flex-none"
        value={draft}
        placeholder={placeholder}
        spellCheck={false}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        onChange={(e) => {
          setDraft(e.target.value)
          if (e.target.value === '') setError(undefined)
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
        }}
      />
      {error ? (
        <span role="alert" className="basis-full text-bad text-sm">
          {error}
        </span>
      ) : null}
    </div>
  )
}

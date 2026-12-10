import { useLingui } from '@lingui/react/macro'
import { useState } from 'react'
import { isPlatformId } from '@/lib/base58'
import { useSetSearch } from './common'

/** A one-field form for a Platform ID: the value goes to `onSubmit` only when it is a valid ID (or empty, if `optional`). */
export function IdForm({
  initial = '',
  label,
  placeholder,
  submit,
  invalid,
  optional = false,
  clearOnSubmit = false,
  onInvalid,
  onSubmit,
}: {
  initial?: string
  label: string
  placeholder?: string
  submit: string
  invalid: string
  optional?: boolean
  clearOnSubmit?: boolean
  /** Called when the input is refused, so the page can drop what the last good input showed. */
  onInvalid?: () => void
  onSubmit: (value: string) => void
}) {
  const [draft, setDraft] = useState(initial)
  const [problem, setProblem] = useState<string>()
  return (
    <form
      className="rx-idform"
      onSubmit={(e) => {
        e.preventDefault()
        const value = draft.trim()
        if (!(optional && value === '') && !isPlatformId(value)) {
          setProblem(invalid)
          onInvalid?.()
          return
        }
        setProblem(undefined)
        if (clearOnSubmit) setDraft('')
        onSubmit(value)
      }}
    >
      <label className="rx-idform__field">
        <span>{label}</span>
        <input
          className="dh-input rx-mono"
          value={draft}
          placeholder={placeholder}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={problem ? true : undefined}
          onChange={(e) => {
            setDraft(e.target.value)
          }}
        />
      </label>
      <button type="submit" className="dh-btn">
        {submit}
      </button>
      {problem ? (
        <span role="alert" className="rx-idform__problem text-bad">
          {problem}
        </span>
      ) : null}
    </form>
  )
}

/** Platform answers group membership and contract nonces only for contracts it is told about. */
export function ContractForm({
  contract,
  onInvalid,
  onSubmitted,
}: {
  contract: string | undefined
  onInvalid?: () => void
  onSubmitted?: () => void
}) {
  const { t } = useLingui()
  const setSearch = useSetSearch()
  return (
    <IdForm
      key={contract ?? ''}
      initial={contract}
      label={t`Contract ID`}
      placeholder={t`Paste a contract ID`}
      submit={t`Check`}
      invalid={t`That isn’t a contract ID: it is 43 or 44 base58 characters.`}
      optional
      onInvalid={onInvalid}
      onSubmit={(c) => {
        onSubmitted?.()
        setSearch({ contract: c === '' ? undefined : c })
      }}
    />
  )
}

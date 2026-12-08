import { msg } from '@lingui/core/macro'
import { useLingui } from '@lingui/react/macro'
import type { MessageDescriptor } from '@lingui/core'
import * as Dialog from '@radix-ui/react-dialog'
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { isEditableTarget } from '@/features/search'

interface ShortcutsApi {
  open(): void
}

const Context = createContext<ShortcutsApi>({ open: () => undefined })

export function useShortcuts(): ShortcutsApi {
  return useContext(Context)
}

const ROWS: { keys: string[]; does: MessageDescriptor }[] = [
  { keys: ['/'], does: msg`Search Radar` },
  { keys: ['Ctrl', 'K'], does: msg`Search Radar (⌘K on a Mac)` },
  { keys: ['?'], does: msg`Show these shortcuts` },
  { keys: ['Esc'], does: msg`Close a dialog or the search` },
  { keys: ['↑', '↓'], does: msg`Move through search results` },
  { keys: ['Enter'], does: msg`Open the result, or all results` },
  { keys: ['j', 'k'], does: msg`Move through table rows` },
  { keys: ['Enter'], does: msg`Open the selected table row` },
  { keys: ['Alt', 'Shift', 'P'], does: msg`Open the proof inspector` },
  {
    keys: ['Alt', 'Shift', 'D'],
    does: msg`Open the diagnostics drawer`,
  },
]

export function ShortcutsProvider({ children }: { children: ReactNode }) {
  const { t, i18n } = useLingui()
  const [isOpen, setOpen] = useState(false)
  const open = useCallback(() => setOpen(true), [])
  const api = useMemo(() => ({ open }), [open])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === '?' && !isEditableTarget(e.target)) {
        e.preventDefault()
        setOpen(true)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  return (
    <Context value={api}>
      {children}
      <Dialog.Root open={isOpen} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="rx-dialog__scrim" />
          <Dialog.Content aria-describedby={undefined} className="rx-dialog">
            <Dialog.Title className="rx-dialog__title">{t`Keyboard shortcuts`}</Dialog.Title>
            <dl className="rx-keys">
              {ROWS.map((row) => (
                <div key={row.keys.join('+') + row.does.id}>
                  <dt>
                    {row.keys.map((k) => (
                      <kbd key={k}>{k}</kbd>
                    ))}
                  </dt>
                  <dd>{i18n._(row.does)}</dd>
                </div>
              ))}
            </dl>
            <Dialog.Close className="dh-btn">{t`Close`}</Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </Context>
  )
}

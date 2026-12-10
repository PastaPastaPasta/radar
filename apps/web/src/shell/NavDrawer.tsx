import { useLingui } from '@lingui/react/macro'
import * as Dialog from '@radix-ui/react-dialog'
import type { ReactNode } from 'react'
import { Icon } from '@/ui'

/** The navigation as a drawer, where the screen has no room for it as a column. */
export function NavDrawer({
  open,
  onOpenChange,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  children: ReactNode
}) {
  const { t } = useLingui()
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="rx-drawer__scrim" />
        <Dialog.Content className="rx-drawer rx-side" aria-describedby={undefined} data-nav-drawer>
          <Dialog.Title className="dh-sr">{t`Navigation`}</Dialog.Title>
          {children}
          <Dialog.Close className="rx-iconbtn rx-drawer__close" aria-label={t`Close`}>
            <Icon name="x" />
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

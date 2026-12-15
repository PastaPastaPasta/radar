import { useLingui } from '@lingui/react/macro'
import { useCallback } from 'react'
import type { PeToken } from '@/data/pe/schemas'
import { useNetwork } from '@/features/entity'
import { wellKnownTokens } from '@/lib/well-known'
import { localizationsOf, pickLocalization } from '../token/token-config'

/** The name a row shows: the UI language's from the index's own localisations, else the well-known symbol. */
export function useTokenName() {
  const { i18n } = useLingui()
  const net = useNetwork()
  return useCallback(
    (id: string, localizations: PeToken['localizations']): string | undefined => {
      const known = wellKnownTokens(net).find((k) => k.id === id)
      const parsed = localizationsOf({ conventions: { localizations: localizations ?? {} } })
      return pickLocalization(parsed, i18n.locale)?.singular ?? known?.symbol
    },
    [net, i18n.locale],
  )
}

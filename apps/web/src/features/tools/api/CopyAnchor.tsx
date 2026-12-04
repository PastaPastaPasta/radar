import { useLingui } from '@lingui/react/macro'
import { useRouterState } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { announce, Icon } from '@/ui'
import { copyText } from '@/ui/clipboard'

const COPIED_MS = 1400

/** Copies the address of this page, with its search and `#id`, for a link straight to one card. */
export function CopyAnchor({ id, title }: { id: string; title: string }) {
  const { t } = useLingui()
  const [done, setDone] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const href = useRouterState({ select: (s) => s.location.href })
  const link = () => {
    const url = new URL(href, window.location.origin)
    url.hash = id
    return url.href
  }
  return (
    <button
      type="button"
      className="dh-btn dh-btn--sm"
      data-copy-anchor={id}
      aria-label={t`Copy link to ${title}`}
      title={t`Copy link to ${title}`}
      onClick={() => {
        void copyText(link()).then((ok) => {
          if (!ok) return
          setDone(true)
          announce(t`Link copied`)
          window.clearTimeout(timer.current)
          timer.current = window.setTimeout(() => {
            setDone(false)
          }, COPIED_MS)
        })
      }}
    >
      <Icon name={done ? 'check' : 'link'} size="sm" />
    </button>
  )
}

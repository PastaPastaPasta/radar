import { useLingui } from '@lingui/react/macro'
import { useSearch } from '@tanstack/react-router'
import { PageFrame } from '@/features/entity'
import { CurrentEpoch } from './CurrentEpoch'
import { CurrentEpochActivity } from './EpochActivity'
import { Proposers } from './Proposers'
import { RadarZone } from './RadarZone'
import { RangeTable } from './RangeTable'

export function EpochsPage() {
  const { t } = useLingui()
  const { from, to } = useSearch({ from: '/epochs' })
  return (
    <PageFrame
      path="/epochs"
      title={t`Epochs`}
      eyebrow={t`Platform`}
      layer="platform"
      lede={t`Where the current Platform epoch stands, who proposes blocks in it, and the epochs before it.`}
    >
      <CurrentEpoch />
      <CurrentEpochActivity />
      <RadarZone />
      <Proposers />
      <RangeTable from={from} to={to} />
    </PageFrame>
  )
}

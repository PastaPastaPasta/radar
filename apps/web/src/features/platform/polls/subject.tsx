import { useLingui } from '@lingui/react/macro'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { DPNS } from '@/data/query/prefetch/p-vote'
import type { VotePollDto } from '@/data/sdk/methods'
import { sdkQueries } from '@/data/sdk/queries'
import { Entity } from '@/features/entity'
import type { NetworkId } from '@/lib/network'
import { DECISION_PROPOSALS } from '@/lib/well-known'

/** The contest a poll belongs to: a DPNS name by its label, anything else with the place to look it up. */
export function pollContest(p: VotePollDto): { id: string; search?: Record<string, string> } {
  const tail = p.indexValues[p.indexValues.length - 1]
  const id = typeof tail === 'string' || typeof tail === 'number' ? String(tail) : ''
  const dpns = p.documentTypeName === DPNS.type && p.contractId === DPNS.contractId()
  return dpns
    ? { id }
    : { id, search: { contract: p.contractId, type: p.documentTypeName, index: p.indexName } }
}

/** The proposal document a decision proposal's poll decides; `undefined` for a contest. */
export function pollProposal(
  p: VotePollDto,
): { contract: string; type: string; id: string } | undefined {
  return p.proposalId
    ? { contract: p.contractId, type: p.documentTypeName, id: p.proposalId }
    : undefined
}

/** Drive's limit on the values of an `in` clause. */
const MAX_IN = 100

/** The titles of the decision proposals among `polls`, by proposal id, from one proof-checked query. */
export function useProposalTitles(net: NetworkId, polls: readonly VotePollDto[], enabled = true) {
  const ids = [...new Set(polls.flatMap((p) => (p.proposalId ? [p.proposalId] : [])))]
    .slice(0, MAX_IN)
    .sort()
  const query = useQuery({
    ...sdkQueries['documents.query'](net, {
      contractId: DECISION_PROPOSALS.contractId,
      type: DECISION_PROPOSALS.type,
      where: [['$id', 'in', ids]],
      limit: ids.length,
    }),
    enabled: enabled && ids.length > 0,
    placeholderData: keepPreviousData,
  })
  return useMemo(() => {
    const titles = new Map<string, string>()
    for (const doc of query.data?.data ?? []) {
      if (typeof doc.data.title === 'string') titles.set(doc.id, doc.data.title)
    }
    return titles
  }, [query.data])
}

/** A poll's chip: the contest it decides, or the decision proposal by its title. */
export function PollSubject({ poll, titles }: { poll: VotePollDto; titles: Map<string, string> }) {
  const { t } = useLingui()
  const doc = pollProposal(poll)
  if (doc) {
    return (
      <Entity
        kind="document"
        id={`${doc.contract}/${doc.type}/${doc.id}`}
        label={<>{titles.get(doc.id) ?? t`Decision proposal`}</>}
      />
    )
  }
  const c = pollContest(poll)
  return <Entity kind="contest" id={c.id} search={c.search} />
}

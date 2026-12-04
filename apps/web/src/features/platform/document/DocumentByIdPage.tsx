import { useLingui } from '@lingui/react/macro'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useDecentralizedOnly } from '@/data/health'
import { stampOf } from '@/data/envelope'
import { peQueries } from '@/data/pe/queries'
import { PageFrame, useNetwork } from '@/features/entity'
import { isPlatformId } from '@/lib/base58'
import { isDevnet } from '@/lib/network'
import { Empty, ErrorState, Hash, LinkOut, Skeleton, Unavailable } from '@/ui'

/**
 * A document named by its ID alone, as Platform Explorer links it. Platform reads a document by its contract and type,
 * so Platform Explorer's index finds those, and the address is replaced by the document's own page.
 */
export function DocumentByIdPage({ id }: { id: string }) {
  const { t } = useLingui()
  const net = useNetwork()
  const off = useDecentralizedOnly()
  const valid = isPlatformId(id)
  return (
    <PageFrame
      path="/document/$id"
      title={t`Document`}
      eyebrow={t`Platform`}
      layer="platform"
      share
      {...(valid ? { record: { kind: 'document' as const, id } } : {})}
      actions={
        <LinkOut to={{ app: 'pe', path: `/document/${id}`, net }}>
          {t`Open in Platform Explorer`}
        </LinkOut>
      }
    >
      {!valid ? (
        <Empty
          kind="not-found"
          title={t`That isn’t a document address.`}
          body={<Hash value={id} display="wrap" copy={false} />}
        />
      ) : off ? (
        <ContractAndTypeNeeded id={id} />
      ) : isDevnet(net) ? (
        <Empty
          kind="unsupported-network"
          title={t`Platform Explorer doesn't index devnets`}
          body={<SearchByPath id={id} />}
        />
      ) : (
        <Lookup id={id} />
      )}
    </PageFrame>
  )
}

function Lookup({ id }: { id: string }) {
  const { t } = useLingui()
  const net = useNetwork()
  const navigate = useNavigate()
  const query = useQuery(peQueries.search(net, id))
  const found = query.data?.data?.documents?.find(
    (d) => d.identifier === id && d.dataContractIdentifier && d.documentTypeName,
  )
  const contract = found?.dataContractIdentifier ?? undefined
  const type = found?.documentTypeName ?? undefined

  useEffect(() => {
    if (!contract || !type) return
    void navigate({
      to: '/document/$contract/$type/$id',
      params: { contract, type, id },
      search: ((prev: Record<string, unknown>) => prev) as never,
      replace: true,
    })
  }, [contract, type, id, navigate])

  if (query.isPending || found) {
    return (
      <div data-document-lookup aria-busy="true">
        <Skeleton shape="block" height={220} />
      </div>
    )
  }
  if (query.isError) {
    return (
      <ErrorState
        error={query.error}
        source="pe"
        onRetry={() => {
          void query.refetch()
        }}
      />
    )
  }
  return (
    <Empty
      kind="not-found"
      title={t`Platform Explorer has no document with this ID.`}
      source={stampOf(query.data)}
      body={<SearchByPath id={id} />}
    />
  )
}

function ContractAndTypeNeeded({ id }: { id: string }) {
  const { t } = useLingui()
  return (
    <div className="grid gap-4">
      <Unavailable
        source="pe"
        title={t`Opening a document needs its contract and type; finding them from its ID alone needs Platform Explorer`}
      />
      <p className="m-0 text-center text-sm">
        <SearchByPath id={id} />
      </p>
    </div>
  )
}

function SearchByPath({ id }: { id: string }) {
  const { t } = useLingui()
  return (
    <Link to="/search" search={{ q: id }}>
      {t`Search for this ID, or paste the document as contract/type/ID`}
    </Link>
  )
}

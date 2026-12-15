import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { throwRedirect } from '@/app/redirect'
import { SearchPage } from '@/features/search'

const searchPageSearch = z.object({
  q: z.string().optional().catch(undefined),
  /** Platform Explorer's name for `q`. */
  query: z.string().optional().catch(undefined),
})

export const Route = createFileRoute('/search')({
  validateSearch: searchPageSearch,
  beforeLoad: ({ search }) => {
    if (search.query !== undefined) {
      throwRedirect({ to: '/search', search: { q: search.q ?? search.query } }, search)
    }
  },
  component: SearchRoute,
})

function SearchRoute() {
  const { q } = Route.useSearch()
  return <SearchPage key={q ?? ''} q={q} />
}

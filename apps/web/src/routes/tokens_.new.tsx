import { createFileRoute, stripSearchParams } from '@tanstack/react-router'
import { z } from 'zod'
import { zDefault, zOpt } from '@/app/search'
import { NewTokenPage } from '@/features/platform'

const defaults = { template: 'fixed' } as const

const newTokenSearch = z.object({
  template: zDefault(z.enum(['fixed', 'mintable', 'perpetual', 'paused']), defaults.template),
  from: zOpt(z.string()),
})

export const Route = createFileRoute('/tokens_/new')({
  validateSearch: newTokenSearch,
  search: { middlewares: [stripSearchParams(defaults)] },
  component: NewTokenPageRoute,
})

function NewTokenPageRoute() {
  return <NewTokenPage search={Route.useSearch()} />
}

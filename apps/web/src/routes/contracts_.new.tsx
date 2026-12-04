import { createFileRoute, stripSearchParams } from '@tanstack/react-router'
import { z } from 'zod'
import { zDefault, zOpt } from '@/app/search'
import { NewContractPage } from '@/features/platform'

const defaults = { template: 'notes' } as const

const newContractSearch = z.object({
  template: zDefault(z.enum(['notes', 'profile', 'registry', 'blank']), defaults.template),
  from: zOpt(z.string()),
})

export const Route = createFileRoute('/contracts_/new')({
  validateSearch: newContractSearch,
  search: { middlewares: [stripSearchParams(defaults)] },
  component: NewContractPageRoute,
})

function NewContractPageRoute() {
  return <NewContractPage search={Route.useSearch()} />
}

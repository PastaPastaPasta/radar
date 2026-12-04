import { createFileRoute } from '@tanstack/react-router'
import { DocumentByIdPage } from '@/features/platform'

export const Route = createFileRoute('/document/$id')({
  component: DocumentByIdRoute,
})

function DocumentByIdRoute() {
  const { id } = Route.useParams()
  return <DocumentByIdPage key={id} id={id} />
}

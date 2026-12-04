const PE_PATH =
  /^\/(?:transactions?|dataContracts?|contestedResources?|masternodeVotes|validator|platformAddress|tokens\/create|developers\/broadcast)(?:\/|$)/
const PE_DOCUMENT = /^\/document\/[^/]+\/?$/

/** Whether an address may be one of Platform Explorer's, so the redirect table (`pe-redirects`) is worth loading. */
export function mayBePePath(pathname: string, query: Record<string, unknown>): boolean {
  return (
    PE_PATH.test(pathname) || (PE_DOCUMENT.test(pathname) && query['contract-id'] !== undefined)
  )
}

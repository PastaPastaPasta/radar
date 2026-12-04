const PE_PATH =
  /^\/(?:transactions?|dataContracts?|document\/[^/]+\/?$|contestedResources?|masternodeVotes|validator|platformAddress|tokens\/create|developers\/broadcast)(?:\/|$)/

/** Whether an address may be one of Platform Explorer's, so the redirect table (`pe-redirects`) is worth loading. */
export function mayBePePath(pathname: string, query: Record<string, unknown>): boolean {
  return (
    PE_PATH.test(pathname) ||
    (pathname.startsWith('/identity/') && String(query.tab).toLowerCase() === 'datacontracts')
  )
}

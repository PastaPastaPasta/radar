export interface FamilyApi {
  href?(product: string, path?: string, opts?: { network?: string | null }): string
  network?: { withNetwork?(url: string, network: string): string }
}

/** The vendored family script's API, where it loaded. */
export const familyApi = (): FamilyApi | undefined =>
  (window as unknown as { dashhq?: FamilyApi }).dashhq

export const FAMILY_HOME = 'https://dashhq.org'

/** The directory of every Dash project, on dashhq.org. */
export function directoryHref(): string {
  try {
    return familyApi()?.href?.('home', '/directory/') ?? `${FAMILY_HOME}/directory/`
  } catch {
    return `${FAMILY_HOME}/directory/`
  }
}

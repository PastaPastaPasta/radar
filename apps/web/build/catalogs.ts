import { createCompiledCatalog, getCatalogs } from '@lingui/cli/api'
import { getConfig } from '@lingui/conf'
import type { Plugin } from 'vite'

/** Preserve package order for compression and the dev server's last-file-wins merge. */
export async function compileLocale(locale: string, watch?: (path: string) => void) {
  const config = getConfig()
  const { sourceLocale, fallbackLocales } = config
  if (!sourceLocale || !fallbackLocales) throw Error('Missing locale fallback configuration')
  const catalogs = await getCatalogs(config)
  const messages: Record<string, unknown> = {}
  for (const catalog of catalogs.sort((a, b) => (a.path < b.path ? -1 : 1))) {
    watch?.(catalog.getFilename(locale))
    const { messages: strings } = await catalog.getTranslations(locale, {
      sourceLocale,
      fallbackLocales,
    })
    const { source, errors } = createCompiledCatalog(locale, strings, { namespace: 'json' })
    if (errors.length) throw errors[0]!.error
    const compiled = JSON.parse(source) as { messages: Record<string, unknown> }
    Object.assign(messages, compiled.messages)
  }
  return messages
}

export function compactCatalogs(): Plugin {
  return {
    name: 'radar:compact-catalogs',
    apply: 'build',
    async load(id) {
      const locale = /\/src\/i18n\/locales\/([^/]+)\/index\.ts$/.exec(id)?.[1]
      if (!locale) return
      const catalog = await compileLocale(locale, (path) => this.addWatchFile(path))
      return `export const messages = JSON.parse(${JSON.stringify(JSON.stringify(catalog))})`
    },
  }
}

import { expect, it } from 'vitest'
import { LOCALE_CODES } from '../src/i18n/locales'
import { compileLocale } from './catalogs'

const loaders = import.meta.glob<{ messages: object }>('../src/i18n/locales/*/index.ts')

it.each(LOCALE_CODES)('ships the same %s messages as the dev server', async (locale) => {
  const { messages } = await loaders[`../src/i18n/locales/${locale}/index.ts`]!()
  expect(await compileLocale(locale)).toEqual(messages)
})

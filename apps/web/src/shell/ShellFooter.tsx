import { useLingui } from '@lingui/react/macro'
import { PageLink, findPage, pageTitle, sectionLabel } from '@/features/search'
import { LanguageSelect } from '@/i18n/LanguageSelect'
import { Icon } from '@/ui'
import { directoryHref, FAMILY_HOME } from './family'
import { RateNote } from './RateNote'
import { useShortcuts } from './shortcuts'

const SOURCE_URL = 'https://github.com/PastaPastaPasta/radar'

/** The pages a reader looks for at the foot of a page, where the navigation column is not on screen to list them. */
const PAGES = ['/sources', '/status', '/api', '/saved', '/settings', '/about']

/**
 * The quiet end of every page: where Radar comes from, the rate behind a USD figure, the language and the keys.
 * `pages` adds links to the utility pages, for a screen where the navigation is a drawer.
 */
export function ShellFooter({ pages = false }: { pages?: boolean }) {
  const { t } = useLingui()
  const shortcuts = useShortcuts()
  return (
    <footer className="rx-footer" data-shell-footer>
      <div className="dh-container rx-footer__in">
        <RateNote />
        <div className="rx-foot">
          <p className="rx-foot__about">
            <a href={FAMILY_HOME} className="rx-foot__wm">
              dashhq
            </a>
            <span>{t`Radar is one of the dashhq tools for the Dash network.`}</span>
          </p>
          <div className="rx-foot__links">
            {pages ? (
              <>
                <PageLink to="/query">{sectionLabel('tools')}</PageLink>
                {PAGES.map((path) => {
                  const page = findPage(path)
                  return page ? (
                    <PageLink key={path} to={path}>
                      {pageTitle(page)}
                    </PageLink>
                  ) : null
                })}
              </>
            ) : null}
            <a href={SOURCE_URL}>{t`Source code`}</a>
            <a href={directoryHref()}>{t`All Dash projects`}</a>
          </div>
          <div className="rx-foot__tools">
            <button type="button" onClick={() => shortcuts.open()}>
              {t`Keyboard shortcuts`}
            </button>
            <span className="rx-foot__lang">
              <Icon name="globe" size="sm" />
              <LanguageSelect label={t`Language`} />
              <Icon name="chevron" size="sm" />
            </span>
          </div>
        </div>
      </div>
    </footer>
  )
}

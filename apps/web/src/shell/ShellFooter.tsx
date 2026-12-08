import { useLingui } from '@lingui/react/macro'
import { LanguageSelect } from '@/i18n/LanguageSelect'
import { Icon } from '@/ui'
import { directoryHref, FAMILY_HOME } from './family'
import { RateNote } from './RateNote'
import { useShortcuts } from './shortcuts'

const SOURCE_URL = 'https://github.com/PastaPastaPasta/radar'

/** The quiet end of every page: where Radar comes from, the rate behind a USD figure, the language and the keys. */
export function ShellFooter() {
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

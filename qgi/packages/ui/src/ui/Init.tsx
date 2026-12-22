// Écran d'initialisation (lecture de la source par `mountQgi`) et résumé de la source une fois prête.
import { INIT_STEPS, type InitProgress, type InitReport } from '@qgi/core'
import { useQgi } from './context.js'
import type { Translate } from '../i18n.js'
import { Icon } from './icons.js'

export function InitScreen({ t, progress }: { t: Translate; progress: InitProgress | null }) {
  if (!progress) return <p className="qgi-muted" role="status">{t('qgi.loading')}</p>
  const at = INIT_STEPS.indexOf(progress.step)
  const part = progress.total > 0 ? progress.done / progress.total : 1
  const pct = Math.round(((at + part) / INIT_STEPS.length) * 100)
  return (
    <div className="qgi-init" data-testid="qgi-init">
      <p className="qgi-init-title">{t('qgi.init.title')}</p>
      <p className="qgi-muted qgi-small">{t('qgi.init.sub')}</p>
      <progress className="qgi-init-bar" max={100} value={pct} aria-label={t('qgi.init.title')} />
      <ol className="qgi-init-steps">
        {INIT_STEPS.map((s, i) => (
          <li key={s} data-state={i < at ? 'done' : i === at ? 'now' : 'next'} aria-current={i === at ? 'step' : undefined}>
            <span className="qgi-init-mark" aria-hidden="true">{i < at ? '✓' : ''}</span>
            <span>{t('qgi.init.step.' + s)}{i === at && progress.total > 1 ? <span className="qgi-muted"> {progress.done} / {progress.total}</span> : null}</span>
          </li>
        ))}
      </ol>
      <span className="qgi-sr" role="status">{t('qgi.init.step.' + progress.step)}</span>
    </div>
  )
}

interface Summary extends InitReport { created_at: string }

export function SourceSummary() {
  const { t, provider, uiLang } = useQgi()
  const p = provider as unknown as { summary?: () => Summary | null; reread?: () => void } | null
  const s = p?.summary?.() ?? null
  if (!s) return null
  const n = (x: number) => x.toLocaleString(uiLang)
  const when = new Date(s.created_at)
  return (
    <details className="qgi-source" data-testid="qgi-source">
      <summary>{t('qgi.src.line', { c: n(s.classes), r: n(s.relations), a: n(s.attributes) })}</summary>
      <div className="qgi-source-body qgi-small">
        {s.instances !== null && <p>{t('qgi.src.instances', { n: n(s.instances) })}</p>}
        {!Number.isNaN(when.getTime()) && <p className="qgi-muted">{t('qgi.src.read', { d: when.toLocaleString(uiLang, { dateStyle: 'medium', timeStyle: 'short' }) })}</p>}
        {s.warnings.length > 0 && <ul>{s.warnings.map((w) => <li key={w.code + w.step}>{t('qgi.init.warn.' + w.code, { step: t('qgi.init.step.' + w.step), n: String(w.detail ?? '') })}</li>)}</ul>}
        {p?.reread && <button type="button" className="qgi-btn" onClick={() => p.reread!()} data-testid="qgi-reread"><Icon name="refresh" /><span>{t('qgi.src.reread')}</span></button>}
      </div>
    </details>
  )
}

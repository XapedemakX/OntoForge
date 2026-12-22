// Sorties du composant (config.outputs) : SPARQL et arbre de requête, en lecture seule, dans un seul volet replié sous les résultats.
import { useState } from 'react'
import { useQgi } from './context.js'
import { Icon } from './icons.js'

export function CodeOut({ sparql, tree, onToFree }: { sparql: string | null; tree: unknown; onToFree?: (sparql: string) => void }) {
  const { t, cfg } = useQgi()
  const [copied, setCopied] = useState<'ok' | 'failed' | null>(null)
  const showSparql = cfg.outputs.includes('sparql') && !!sparql
  const showTree = cfg.outputs.includes('tree') && !!tree
  if (!showSparql && !showTree) return null
  const copy = () => {
    if (!sparql) return
    const done = (v: 'ok' | 'failed') => { setCopied(v); window.setTimeout(() => setCopied(null), v === 'ok' ? 1500 : 6000) }
    if (!navigator.clipboard?.writeText) { done('failed'); return }
    void navigator.clipboard.writeText(sparql).then(() => done('ok'), () => done('failed'))
  }
  return (
    <details className="qgi-fold qgi-out" data-testid="qgi-tech">
      <summary><Icon name="chevronRight" /><Icon name="code" /><span>{t('qgi.out.tech')}</span><span className="qgi-muted qgi-small">{[showSparql && 'SPARQL', showTree && t('qgi.out.tree')].filter(Boolean).join(' · ')}</span></summary>
      <div className="qgi-fold-body">
        {showSparql && (
          <div data-testid="qgi-sparql-out">
            <h4>{t('qgi.out.sparql')}</h4>
            <div className="qgi-out-tools">
              <button type="button" className="qgi-btn" onClick={copy}><Icon name={copied === 'ok' ? 'check' : 'copy'} /><span>{copied === 'ok' ? t('qgi.copied') : t('qgi.copy')}</span></button>
              {onToFree && cfg.modes.includes('free') && <button type="button" className="qgi-btn" onClick={() => onToFree(sparql!)} data-testid="qgi-to-free"><Icon name="arrowRight" /><span>{t('qgi.out.toFree')}</span></button>}
            </div>
            {copied === 'failed' && <p className="qgi-notice qgi-warn" role="alert"><Icon name="alert" /> <span>{t('qgi.copyFailed')}</span></p>}
            {/* I5 (revue mobile) : texte en lecture seule dans un <pre> focalisable (pas de zoom d'iOS au focus d'une zone de saisie) */}
            <pre className="qgi-code qgi-code-out" tabIndex={0} aria-label={t('qgi.out.sparql')} data-testid="qgi-sparql">{sparql}</pre>
          </div>
        )}
        {showTree && (
          <div data-testid="qgi-tree-out">
            <h4>{t('qgi.out.tree')}</h4>
            <pre className="qgi-code" tabIndex={0} aria-label={t('qgi.out.tree')}>{JSON.stringify(tree, (_k, v) => (typeof v === 'bigint' ? Number(v) : v), 2)}</pre>
          </div>
        )}
      </div>
    </details>
  )
}

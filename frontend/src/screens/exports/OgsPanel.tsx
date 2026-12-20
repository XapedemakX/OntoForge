import { useState } from 'react'
import { api } from '../../api'
import { CodeEditor, ErrorView, copy, download, useToast } from '../../ui'
import { useT } from '../../i18n'
import { OGS_FORMATS, formatBytes, groupWarnings, ogsBadgeClass, ogsMime, safeFilename } from './ogs'
import type { OgsFormat, OgsResult } from './ogs'

/** L78 : sortie complémentaire « OGS » de la cible Neo4j. Lecture seule côté serveur : ouverte au lecteur. */
export function OgsPanel({ pid }: { pid: string }) {
  const t = useT()
  const toast = useToast()
  const [fmt, setFmt] = useState<OgsFormat>('yaml')
  const [res, setRes] = useState<OgsResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<unknown>(null)
  const make = async () => {
    setBusy(true); setErr(null)
    try { setRes(await api.ogs(pid, fmt)) } catch (e) { setErr(e); setRes(null) } finally { setBusy(false) }
  }
  const name = res ? safeFilename(res.filename, res.format) : ''
  return (
    <section className="card" data-testid="ogs" aria-labelledby="ogs-h" style={{ margin: 'var(--s3) 0' }}>
      <div className="row" style={{ flexWrap: 'wrap', gap: 'var(--s2)' }}>
        <div className="grow" style={{ minWidth: 240 }}><b id="ogs-h">{t('ex.ogs.t')}</b><div className="muted">{t('ex.ogs.b')}</div></div>
        <fieldset className="row" style={{ border: 0, padding: 0, margin: 0, gap: 'var(--s2)' }} aria-label={t('ex.ogs.lang')}>
          <legend className="muted" style={{ float: 'left', marginRight: 8 }}>{t('ex.ogs.format')}</legend>
          {OGS_FORMATS.map(f => <label key={f} className="row" style={{ gap: 4, minHeight: 44, alignItems: 'center' }}>
            <input type="radio" name="ogs-format" value={f} checked={fmt === f} onChange={() => setFmt(f)} data-testid={`ogs-fmt-${f}`} />{f.toUpperCase()}</label>)}
        </fieldset>
        <button className="btn" style={{ minHeight: 44 }} data-testid="ogs-make" disabled={busy} onClick={() => void make()}>{busy ? t('ex.ogs.busy') : t('ex.ogs.make')}</button>
      </div>
      <div role="status" aria-live="polite" className="muted" data-testid="ogs-status">
        {res && t('ex.ogs.stats', { nodes: res.stats.nodes, rels: res.stats.relationships, cons: res.stats.constraints, idx: res.stats.indexes, size: formatBytes(res.stats.bytes) })}
      </div>
      <ErrorView error={err} what={t('ex.ogs.what')} />
      {res && <>
        <h3 style={{ margin: 'var(--s3) 0 var(--s1)' }}>{t('ex.ogs.warn', { n: res.warnings.length })}</h3>
        {res.warnings.length === 0 && <div className="muted">{t('ex.ogs.none')}</div>}
        <div data-testid="ogs-warnings">{groupWarnings(res.warnings).map(g => <div key={g.kind}>
          <div><span className={`badge ${ogsBadgeClass(g.kind)}`}>{t(`ex.ogs.kind.${g.kind}`)}</span> <span className="muted">{g.items.length}</span></div>
          <ul>{g.items.map((w, i) => <li key={w.code + i}><code>{w.code}</code> {w.message}
            {w.findings && w.findings.length > 0 && <span className="muted"> ({t('ex.ogs.findings', { n: w.findings.length })})</span>}</li>)}</ul>
        </div>)}</div>
        <div className="pane" style={{ marginTop: 'var(--s2)' }}>
          <div className="hd"><b className="grow">{t('ex.ogs.preview')} : <code>{name}</code></b>
            <button className="btn sm" style={{ minHeight: 44 }} data-testid="ogs-copy" onClick={async () => toast((await copy(res.content)) ? t('ex.copied') : t('ex.copyfail'))}>{t('ex.ogs.copy')}</button>
            <button className="btn sm" style={{ minHeight: 44 }} data-testid="ogs-download" onClick={() => download(name, res.content, ogsMime(res.format))}>{t('ex.ogs.download')}</button></div>
          <div className="codeview" data-testid="ogs-preview"><CodeEditor key={name} value={res.content} readOnly filename={name} /></div>
        </div>
      </>}
    </section>
  )
}

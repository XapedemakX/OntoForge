// Tableau de résultats : texte seulement (aucun HTML, aucune IRI en lien), défilement horizontal au clavier, copie tabulée ;
// L84 : aperçu en graphe (SVG sans dépendance, borné, alternative textuelle) quand le résultat contient des IRI ; sous 640 px de
// conteneur, résultats en cartes (une carte par ligne, colonne / valeur), avec une bascule vers le tableau (revue mobile, B2).
import { useEffect, useMemo, useState, type KeyboardEvent } from 'react'
import { buildGraph, MAX_NODES, type Graph } from '../graph.js'
import { cellView, columnTitles, safeText, toTsv } from '../results.js'
import type { RunState } from './useRun.js'
import { useQgi } from './context.js'
import { Icon } from './icons.js'

/** Cartes affichées d'un coup (puis « Afficher plus ») : un résultat de 5 000 lignes ne crée pas 5 000 cartes. */
export const CARDS_STEP = 50

/** `tree` : arbre de la requête, s'il existe ; il donne aux colonnes leur titre lisible. */
export function Results({ state, idle, id, tree }: { state: RunState; idle?: string; id?: string; tree?: unknown }) {
  const { t, vocab, uid, narrow, labelsLang } = useQgi()
  const [copied, setCopied] = useState<'ok' | 'failed' | null>(null)
  const [view, setView] = useState<'table' | 'graph'>('table')
  const [tableOnPhone, setTableOnPhone] = useState(false)
  const [cardsShown, setCardsShown] = useState(CARDS_STEP)
  const r = state.result
  useEffect(() => setCardsShown(CARDS_STEP), [r])
  const graph = useMemo(() => (r && r.rows.length ? buildGraph(r.columns, r.rows) : null), [r])
  const named = useMemo(() => columnTitles(tree, vocab.withLang(labelsLang), t('qgi.cols.label')), [tree, vocab, labelsLang, t])
  const title = (c: string) => named.titles.get(c) ?? c
  // une colonne de libellés entièrement vide n'apprend rien : elle n'est pas montrée
  const columns = useMemo(() => (r ? r.columns.filter((c) => !named.labels.has(c) || r.rows.some((row) => row[c])) : []), [r, named])
  const shown = graph ? view : 'table'
  const cards = narrow && !tableOnPhone
  const label = (iri: string): string | null => (vocab.entity(iri) ? vocab.label(iri) : null)
  const copy = () => {
    if (!r) return
    const done = (v: 'ok' | 'failed') => { setCopied(v); window.setTimeout(() => setCopied(null), v === 'ok' ? 1500 : 6000) }
    // I7 (revue mobile) : un échec du presse-papiers est dit, plus jamais muet
    if (!navigator.clipboard?.writeText) { done('failed'); return }
    void navigator.clipboard.writeText(toTsv(columns, r.rows, named.titles)).then(() => done('ok'), () => done('failed'))
  }
  const capId = `${uid}-res-cap`
  return (
    <section className="qgi-results" id={id} tabIndex={id ? -1 : undefined} aria-label={t('qgi.res.title')} aria-busy={state.busy} data-testid="qgi-results">
      <div className="qgi-status" role="status" aria-live="polite">
        {state.busy ? t('qgi.res.busy') : r ? summary(t, r) : ''}
      </div>
      {state.error && <p className="qgi-notice qgi-error" role="alert" data-testid="qgi-run-error"><Icon name="alert" /> <span>{state.error.message}</span></p>}
      {!state.ran && !state.busy && idle && <p className="qgi-muted">{idle}</p>}
      {r && r.boolean !== null && <p className="qgi-ask" data-testid="qgi-ask">{r.boolean ? t('qgi.res.yes') : t('qgi.res.no')}</p>}
      {r && r.boolean === null && r.rows.length === 0 && !state.busy && <p className="qgi-muted" data-testid="qgi-empty">{t('qgi.res.empty')}</p>}
      {r && r.rows.length > 0 && (
        <>
          <div className="qgi-res-tools">
            {graph && <ViewTabs uid={uid} view={shown} setView={setView} />}
            {narrow && shown === 'table' && (
              <button type="button" className={'qgi-btn' + (tableOnPhone ? ' qgi-on' : '')} aria-pressed={tableOnPhone} onClick={() => setTableOnPhone((x) => !x)} data-testid="qgi-res-layout">
                <Icon name="table" /><span>{t('qgi.res.asTable')}</span></button>
            )}
            <button type="button" className="qgi-btn" onClick={copy} data-testid="qgi-copy-results"><Icon name={copied === 'ok' ? 'check' : 'copy'} /><span>{copied === 'ok' ? t('qgi.copied') : t('qgi.res.copy')}</span></button>
          </div>
          {copied === 'failed' && <p className="qgi-notice qgi-warn" role="alert" data-testid="qgi-copy-failed"><Icon name="alert" /> <span>{t('qgi.copyFailed')}</span></p>}
          {shown === 'graph' && graph && <GraphView g={graph} label={label} title={title} id={`${uid}-res-panel`} />}
          {shown === 'table' && cards && (
            <div id={`${uid}-res-panel`} className="qgi-cards-wrap" data-testid="qgi-cards">
              <p id={capId} className="qgi-sr">{t('qgi.res.caption', { n: r.rows.length })}</p>
              <ol className="qgi-cards" aria-labelledby={capId}>
                {r.rows.slice(0, cardsShown).map((row, i) => (
                  <li key={i} className="qgi-card">
                    <dl>{columns.map((c) => {
                      const v = cellView(row[c], vocab.prefixes, label)
                      return <div key={c} className="qgi-card-row"><dt title={c}>{title(c)}</dt><dd className={'qgi-c-' + v.kind} title={v.title ?? undefined}>{v.text || '—'}</dd></div>
                    })}</dl>
                  </li>
                ))}
              </ol>
              {cardsShown < r.rows.length && (
                <button type="button" className="qgi-btn" onClick={() => setCardsShown((n) => n + CARDS_STEP)} data-testid="qgi-cards-more">
                  <Icon name="plus" /><span>{t('qgi.res.more', { n: Math.min(CARDS_STEP, r.rows.length - cardsShown), left: r.rows.length - cardsShown })}</span></button>
              )}
            </div>
          )}
          {!(shown === 'table' && cards) && (
            <div hidden={shown !== 'table'} id={shown === 'table' ? `${uid}-res-panel` : undefined} className="qgi-table-wrap" tabIndex={0} role="region" aria-labelledby={capId}>
              <table className="qgi-table" data-testid="qgi-table">
                <caption id={capId} className="qgi-sr">{t('qgi.res.caption', { n: r.rows.length })}</caption>
                <thead><tr>{columns.map((c) => <th key={c} scope="col" title={c}>{title(c)}</th>)}</tr></thead>
                <tbody>
                  {r.rows.map((row, i) => (
                    <tr key={i}>{columns.map((c) => { const v = cellView(row[c], vocab.prefixes, label); return <td key={c} className={'qgi-c-' + v.kind} title={v.title ?? undefined}>{v.text}</td> })}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  )
}

function ViewTabs({ uid, view, setView }: { uid: string; view: 'table' | 'graph'; setView: (v: 'table' | 'graph') => void }) {
  const { t } = useQgi()
  const views = ['table', 'graph'] as const
  const keys = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return
    e.preventDefault()
    const next = view === 'table' ? 'graph' : 'table'
    const to = e.key === 'Home' ? 'table' : e.key === 'End' ? 'graph' : next
    setView(to)
    const list = e.currentTarget.parentElement
    window.requestAnimationFrame(() => list?.querySelector<HTMLButtonElement>(`[data-view=${to}]`)?.focus())
  }
  return (
    <div className="qgi-tabs qgi-subtabs" role="tablist" aria-label={t('qgi.res.view')}>
      {views.map((v) => (
        <button key={v} type="button" role="tab" className="qgi-tab" aria-selected={view === v} aria-controls={`${uid}-res-panel`} tabIndex={view === v ? 0 : -1}
          data-view={v} data-testid={`qgi-view-${v}`} onClick={() => setView(v)} onKeyDown={keys}>
          <Icon name={v === 'table' ? 'table' : 'graph'} /><span>{t('qgi.res.' + v)}</span></button>
      ))}
    </div>
  )
}

const short = (iri: string) => iri.replace(/^.*[#/]/, '') || iri
const cut = (s: string, n: number) => (Array.from(s).length > n ? Array.from(s).slice(0, n - 1).join('') + '…' : s)

/** Aperçu en graphe : couches par colonne, nœuds et liens en SVG (texte seulement), liste des liens en alternative. */
function GraphView({ g, label, title, id }: { g: Graph; label: (iri: string) => string | null; title: (c: string) => string; id: string }) {
  const { t } = useQgi()
  const name = (iri: string) => safeText(label(iri) ?? short(iri), 200) // SEC-L84-02
  const byKey = new Map(g.nodes.map((n) => [n.key, n]))
  const titleId = id + '-gt'
  const summaryText = t('qgi.graph.title', { n: g.nodes.length, e: g.edges.length })
  return (
    <div id={id} className="qgi-graph" role="tabpanel" data-testid="qgi-graph">
      <p className="qgi-muted qgi-small" id={titleId}>{summaryText}{g.truncated ? ' · ' + t('qgi.graph.truncated', { n: MAX_NODES }) : ''}</p>
      <div className="qgi-graph-wrap" tabIndex={0} role="region" aria-labelledby={titleId}>
        <svg className="qgi-graph-svg" viewBox={`0 0 ${g.width} ${g.height}`} width={g.width} height={g.height} role="img" aria-labelledby={titleId} focusable="false">
          {g.columns.map((c, i) => <text key={c} className="qgi-g-col" x={24 + i * 220} y={14}>{cut(title(c), 24)}</text>)}
          {g.edges.map((e, i) => {
            const a = byKey.get(e.from) as Graph['nodes'][number]
            const b = byKey.get(e.to) as Graph['nodes'][number]
            return <line key={i} className="qgi-g-edge" x1={a.x + 160} y1={a.y + 20} x2={b.x} y2={b.y + 20} />
          })}
          {g.nodes.map((n) => (
            <g key={n.key} className={`qgi-g-node qgi-g-c${n.col % 4}`}>
              <title>{safeText(n.iri, 300)}</title>
              <rect x={n.x} y={n.y + 4} width={160} height={32} rx={6} />
              <text x={n.x + 8} y={n.y + 25}>{cut(name(n.iri), 22)}</text>
            </g>
          ))}
        </svg>
      </div>
      <details className="qgi-fold qgi-graph-alt" data-testid="qgi-graph-alt">
        <summary><Icon name="chevronRight" /><Icon name="list" /><span>{t('qgi.graph.list')}</span></summary>
        <div className="qgi-fold-body">
          {g.edges.length > 0 ? (
            <ul className="qgi-small">{g.edges.map((e, i) => <li key={i}>{name(byKey.get(e.from)!.iri)} → {name(byKey.get(e.to)!.iri)}</li>)}</ul>
          ) : (
            <ul className="qgi-small">{g.nodes.map((n) => <li key={n.key}>{name(n.iri)}</li>)}</ul>
          )}
        </div>
      </details>
    </div>
  )
}

export function summary(t: ReturnType<typeof useQgi>['t'], r: NonNullable<RunState['result']>): string {
  const parts = [t('qgi.res.rows', { n: r.rows.length })]
  if (r.total !== null && r.total > r.rows.length) parts.push(t('qgi.res.total', { n: r.total }))
  else if (r.truncated) parts.push(t('qgi.res.truncated'))
  if (r.elapsed_ms !== null) parts.push(t('qgi.res.ms', { n: Math.round(r.elapsed_ms) }))
  return parts.join(' · ')
}

import { useEffect, useMemo, useRef, useState } from 'react'
import cytoscape from 'cytoscape'
import { Button, EmptyState, Icon, SeverityBadge, Tabs } from '../../kit'
import { useT, tr } from '../../i18n'
import { useMobile } from '../../shell/sidePref'
import { download } from '../../ui'
import type { Cell, RunResult } from './qapi'
import { ObjLink, useOpenObject } from './ObjectPanel'

const short = (c: Cell | null | undefined) => (c ? (c.type === 'uri' ? c.value.replace(/^.*[#/]/, '') : c.value) : '')
function csvOf(r: RunResult): string {
  // une valeur qui commence comme une formule est neutralisée (CWE-1236) ; un nombre négatif reste un nombre
  const q = (v: string) => { const s = /^[=+\-@\t\r]/.test(v) && !/^[+-]?\d+([.,]\d+)?$/.test(v) ? `'${v}` : v; return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  return [r.columns.map(q).join(','), ...r.rows.map(row => r.columns.map(c => q(row[c]?.value ?? '')).join(','))].join('\n')
}

/** Contenu d'une cellule : un objet ouvre sa fiche (L100), une valeur reste du texte. */
const CellText = ({ v }: { v: Cell }) => (v.type === 'uri' ? <ObjLink iri={v.value}>{short(v)}</ObjLink> : <>{short(v)}</>)

export function Results({ res, busy, error, ranOnce }: { res: RunResult | null; busy: boolean; error: string | null; ranOnce: boolean }) {
  const t = useT()
  const mob = useMobile()
  const [view, setView] = useState<'table' | 'graph'>('table')
  const [sort, setSort] = useState<{ col: string; desc: boolean } | null>(null)
  useEffect(() => setSort(null), [res])
  const rows = useMemo(() => {
    if (!res) return []
    if (!sort) return res.rows
    const k = (r: Record<string, Cell | null>) => short(r[sort.col])
    const num = res.rows.every(r => { const v = k(r); return v === '' || !isNaN(Number(v)) })
    return [...res.rows].sort((a, b) => { const x = k(a), y = k(b); const c = num ? Number(x) - Number(y) : x.localeCompare(y, undefined, { numeric: true }); return sort.desc ? -c : c })
  }, [res, sort])
  const hasGraph = !!res && res.graph.nodes.length > 0
  return (
    <section className="qres" aria-label={t('q.res')} aria-busy={busy}>
      <div className="qres-hd">
        <h2>{t('q.res')}</h2>
        {res && <>
          <span className="sev info"><Icon name="list-ol" /><b>{res.boolean != null ? String(res.boolean) : res.rows.length}</b>{res.boolean != null ? 'ASK' : t('q.res.rows')}</span>
          <span className="sev info"><Icon name="stopwatch" /><b>{res.elapsed_ms}</b>ms</span>
          {res.truncated && <SeverityBadge severity="review" label={t('q.res.truncated')} />}
        </>}
        <span className="grow" />
        {res && res.rows.length > 0 && <Button size="sm" icon="file-csv" onClick={() => download('resultats.csv', csvOf(res), 'text/csv')}>{t('q.res.csv')}</Button>}
        <Tabs value={view} onChange={setView} items={[['table', t('q.res.table')], ['graph', t('q.res.graph')]]} />
      </div>
      {error && <div className="notice error" role="alert"><Icon name="circle-exclamation" /><div><b>{t('q.err.title')}</b><div>{error}</div></div></div>}
      {!error && !res && !busy && <p className="muted qres-empty">{ranOnce ? '' : t('q.res.idle')}</p>}
      {busy && <p className="muted qres-empty"><Icon name="spinner" className="fa-spin" /> {t('q.running')}</p>}
      {!error && res && view === 'table' && (res.rows.length === 0
        ? <EmptyState pose="loupe" title={t('q.res.none.title')}>{t('q.res.none.body')}</EmptyState>
        : mob ? <ul className="qcards" data-testid="qcards">{rows.slice(0, 200).map((r, i) => <li key={i} className="qcard"><dl>{res.columns.map(c => { const v = r[c]; return <div key={c}><dt>{c}</dt><dd className={v?.type === 'uri' ? 'uri' : ''} title={v?.value}>{v && short(v) ? <CellText v={v} /> : '—'}{v?.['xml:lang'] && <sup>{v['xml:lang']}</sup>}</dd></div> })}</dl></li>)}
            {rows.length > 200 && <li className="muted">{t('mob.q.more', { n: rows.length - 200 })}</li>}</ul>
        : <div className="qtable-wrap"><table className="qtable"><thead><tr>
            {res.columns.map(c => <th key={c} aria-sort={sort?.col === c ? (sort.desc ? 'descending' : 'ascending') : 'none'}><button type="button" onClick={() => setSort(s => (s?.col === c ? { col: c, desc: !s.desc } : { col: c, desc: false }))}>{c}<Icon name={sort?.col === c ? (sort.desc ? 'sort-down' : 'sort-up') : 'sort'} /></button></th>)}
          </tr></thead><tbody>
            {rows.map((r, i) => <tr key={i}>{res.columns.map(c => { const v = r[c]; return <td key={c} title={v?.value} className={v?.type === 'uri' ? 'uri' : ''}>{v && <CellText v={v} />}{v?.['xml:lang'] && <sup>{v['xml:lang']}</sup>}</td> })}</tr>)}
          </tbody></table></div>)}
      {!error && res && view === 'graph' && (hasGraph ? <GraphView res={res} /> : <p className="muted qres-empty">{t('q.res.nograph')}</p>)}
    </section>
  )
}

function GraphView({ res }: { res: RunResult }) {
  const host = useRef<HTMLDivElement>(null)
  const obj = useOpenObject()
  const open = useRef(obj?.open); open.current = obj?.open
  useEffect(() => {
    if (!host.current) return
    const style = getComputedStyle(host.current)
    const css = (v: string) => style.getPropertyValue(v).trim()
    const [panel, ink, accent, line] = [css('--panel'), css('--ink'), css('--accent'), css('--line-strong')]
    const cols = [...new Set(res.graph.nodes.map(n => n.column ?? ''))]
    const palette = [css('--accent'), css('--info'), css('--review'), css('--lost')]
    const cy = cytoscape({
      container: host.current, wheelSensitivity: 0.3,
      elements: [
        ...res.graph.nodes.map(n => ({ data: { id: n.id, label: n.label, ci: cols.indexOf(n.column ?? '') } })),
        ...res.graph.edges.map(e => ({ data: { id: e.id, source: e.source, target: e.target, label: e.label } })),
      ],
      style: ([
        { selector: 'node', style: { 'background-color': panel, 'border-width': 2, 'border-color': (n: cytoscape.NodeSingular) => palette[n.data('ci') % palette.length], label: 'data(label)', color: ink, 'font-size': 13, 'text-valign': 'center', 'text-wrap': 'wrap', 'text-max-width': 120, shape: 'round-rectangle', width: 'label', height: 'label', padding: '8px' } },
        { selector: 'edge', style: { width: 1.4, 'line-color': line, 'target-arrow-color': line, 'target-arrow-shape': 'triangle', 'curve-style': 'bezier', label: 'data(label)', 'font-size': 11, color: ink, 'text-background-color': panel, 'text-background-opacity': 0.85, 'text-background-padding': '1px', 'edge-text-rotation': 'autorotate' } },
        { selector: ':selected', style: { 'border-color': accent, 'line-color': accent, 'border-width': 3 } },
      ] as unknown) as cytoscape.StylesheetStyle[],
      layout: { name: 'cose', animate: false, padding: 24, nodeRepulsion: () => 40000, idealEdgeLength: () => 140 } as cytoscape.LayoutOptions,
    })
    cy.on('tap', 'node', ev => open.current?.(ev.target.id(), ev.target.data('label')))   // L100 : fiche de l'objet
    const at = (c: string) => () => { if (host.current) host.current.style.cursor = c }
    cy.on('mouseover', 'node', at('pointer')); cy.on('mouseout', 'node', at(''))
    return () => cy.destroy()
  }, [res])
  return <div className="qgraph" ref={host} role="img" aria-label={tr('q.graph.aria')} />
}

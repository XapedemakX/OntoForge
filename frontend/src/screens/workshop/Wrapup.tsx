// Restitution de fin de séance (maquette 4) : synthèse à l'écran et aperçu du compte rendu. L'export Word / PDF / Google Docs
// vient en L59 : le bouton est désactivé, avec la mention.
import { useState } from 'react'
import type { Project } from '../../api'
import { useI18n } from '../../i18n'
import { Icon } from '../../kit'
import { Cov, Prio, StatusChip } from './common'
import { ExportBar } from './ExportBar'
import { statusCounts } from './logic'
import type { Session, WorkshopView } from './wapi'

export function Wrapup({ pid, p, view, session }: { pid: string; p: Project; view: WorkshopView; session: Session }) {
  const { t, lang } = useI18n()
  const [fmt, setFmt] = useState<'word' | 'pdf' | 'gdocs'>('word')
  const [logo, setLogo] = useState<'of' | 'own'>('of')
  // L63 (DF-L60-12) : la synthèse et l'aperçu du compte rendu comptent la séance ; avec la projection élargie, les éléments sans séance d'origine comptent aussi (comme le serveur)
  const inScope = (o: { origin?: { session_id: string | null } }) => o.origin?.session_id === session.id || (session.strict_scope === false && !o.origin?.session_id)
  const glossary = view.glossary.filter(inScope)
  const sc = statusCounts(glossary)
  const must = view.questions.filter(q => inScope(q) && q.priority === 'must')
  const mustFull = must.filter(q => q.level === 'full').length
  const open = view.open_points.filter(o => inScope(o) && o.status === 'open')
  const promoted = view.glossary.filter(x => x.promoted && x.promotion_state === 'active')
  const nk = (k: string) => promoted.filter(x => x.promoted!.kind === k).length
  const things = nk('class') + promoted.filter(x => x.promoted!.kind === 'link').length
  const key = [...glossary].sort((a, b) => ['validated', 'defined', 'heard'].indexOf(a.status) - ['validated', 'defined', 'heard'].indexOf(b.status) || (view.votes[b.id]?.votes ?? 0) - (view.votes[a.id]?.votes ?? 0))
  const date = session.date ? new Date(session.date + 'T12:00:00').toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : ''
  const go = (s: string) => { location.hash = `#/projet/${encodeURIComponent(pid)}/${s}` }
  return (
    <div className="ws-wrap" data-testid="ws-wrapup">
      <div className="ws-col">
        <div className="ws-kpis">
          <div className="ws-kpi"><span className="l"><Icon name="book" />{t('ws.glossary')}</span><span className="v">{glossary.length} <small>{t('ws.w.terms')}</small></span>
            <span className="d">{t('ws.w.byStatus', { v: sc.validated, d: sc.defined, h: sc.heard })}</span></div>
          <div className={'ws-kpi' + (must.length && mustFull < must.length ? ' warn' : '')}><span className="l"><Icon name="circle-question" />{t('ws.questionsShort')}</span><span className="v">{view.questions.filter(inScope).length} <small>{t('ws.w.mustN', { n: must.length })}</small></span>
            <span className="d">{t('ws.w.mustCov', { a: mustFull, b: must.length })}</span></div>
          <div className={'ws-kpi' + (open.length ? ' warn' : '')}><span className="l"><Icon name="flag" />{t('ws.openPoints')}</span><span className="v">{open.length} <small>{t('ws.w.open')}</small></span>
            <span className="d">{t('ws.w.withOwner', { n: open.filter(o => o.owner).length })}</span></div>
          <div className="ws-kpi"><span className="l"><Icon name="diagram-project" />{t('ws.w.onto')}</span><span className="v">{things} <small>{t('ws.w.things')}</small></span>
            <span className="d">{t('ws.w.ontoD', { r: nk('relation'), a: nk('attribute'), e: nk('enum_value') })}</span></div>
        </div>
        <div className="ws-two">
          <section className="card fill" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
            <div className="hd"><h2>{t('ws.openPoints')}</h2><span className={'ws-count' + (open.length ? ' hot' : '')}>{open.length}</span></div>
            <div className="bd" style={{ flex: 1, overflow: 'auto' }}><ul className="ws-olist">
              {open.map(o => <li key={o.id}><span className="grow"><span className="txt">{o.text}</span><span className="meta">{o.owner ? t('ws.owner', { who: o.owner }) : <span style={{ color: 'var(--review)' }}>{t('ws.noOwner')}</span>}</span></span></li>)}
              {!open.length && <li className="muted">{t('ws.opEmpty')}</li>}
            </ul></div>
          </section>
          <section className="card fill" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
            <div className="hd"><h2>{t('ws.w.keyTerms')}</h2></div>
            <div className="bd" style={{ flex: 1, overflow: 'auto' }}>
              <ul className="ws-olist">{key.slice(0, 6).map(x => <li key={x.id}><span className="grow"><span className="txt"><b>{x.term}</b></span><span className="meta">{x.definition || t('ws.noDef')}</span></span><StatusChip s={x.status} /></li>)}</ul>
              <ul className="ws-olist">{must.map(q => <li key={q.id}><Prio p="must" /><span className="grow">{q.text}</span><Cov level={q.level} /></li>)}</ul>
            </div>
          </section>
        </div>
        <div className="ws-hand">
          <img src="/krakie/trophee.svg" alt="" width={40} height={40} style={{ imageRendering: 'pixelated' }} />
          <div className="grow"><b>{t('ws.w.forArchitect')}</b><p>{t('ws.w.forArchitectD', { n: promoted.length, o: open.length })}</p></div>
          <button className="btn" type="button" onClick={() => go('versions')}><Icon name="tags" />{t('ws.w.saveVersion')}</button>
          <button className="btn" type="button" onClick={() => go('conformite')}>{t('ws.w.openConformance')} <Icon name="arrow-right" /></button>
        </div>
      </div>
      <section className="ws-cr" aria-labelledby="ws-cr-h">
        <div className="hd">
          <div className="row"><h2 id="ws-cr-h" style={{ fontSize: 13.5 }}>{t('ws.w.report')}</h2><span className="muted" style={{ fontSize: 12 }}>{t('ws.w.preview')}</span><span className="grow" /></div>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <div className="seg" role="group" aria-label={t('ws.w.format')}>
              {([['word', 'file-word', 'Word'], ['pdf', 'file-pdf', 'PDF'], ['gdocs', 'file-lines', 'Google Docs']] as const).map(([k, i, l]) => <button key={k} type="button" aria-pressed={fmt === k} onClick={() => setFmt(k)}><Icon name={i} /> {l}</button>)}
            </div>
            <span className="grow" />
            <div className="seg" role="group" aria-label={t('ws.w.header')}>
              <button type="button" aria-pressed={logo === 'of'} onClick={() => setLogo('of')}>{t('ws.w.ofTemplate')}</button>
              <button type="button" aria-pressed={logo === 'own'} onClick={() => setLogo('own')}><Icon name="image" /> {t('ws.w.yourLogo')}</button>
            </div>
          </div>
        </div>
        <div className="ws-desk">
          <article className="ws-page" aria-label={t('ws.w.pageLabel')}>
            <div className="top">{logo === 'of' ? <div className="lg of">Onto<b>Forge</b></div> : <div className="lg"><Icon name="image" />{t('ws.w.yourLogoSmall')}</div>}
              <div className="ti">{t('ws.w.reportOf')}<br />{date}</div></div>
            <h1>{session.title}</h1>
            <div className="sub">{p.name}{session.participants.length ? ' · ' + t('ws.w.participants', { n: session.participants.length, roles: session.participants.map(x => x.role || x.first_name).join(', ') }) : ''}</div>
            <h2>1. {t('ws.w.objective')}</h2><p>{session.objective || '—'}</p>
            <h2>2. {t('ws.w.glossaryN', { n: glossary.length, v: sc.validated })}</h2>
            <table><thead><tr><th>{t('ws.w.term')}</th><th>{t('ws.w.definition')}</th><th>{t('ws.w.status')}</th></tr></thead>
              <tbody>{key.slice(0, 4).map(x => <tr key={x.id}><td><b>{x.term}</b></td><td>{x.definition}{x.synonyms.length ? ' ' + t('ws.aka', { list: x.synonyms.join(', ') }) : ''}</td><td>{t('ws.status.' + x.status)}</td></tr>)}</tbody></table>
            <h2>3. {t('ws.questionsShort')}</h2>
            <table><thead><tr><th>{t('ws.priority')}</th><th>{t('ws.w.question')}</th><th>{t('ws.w.answers')}</th></tr></thead>
              <tbody>{view.questions.filter(inScope).slice(0, 5).map(q => <tr key={q.id}><td>{t('ws.prioLong.' + q.priority)}</td><td>{q.text}</td><td>{t('ws.covLong.' + q.level)}</td></tr>)}</tbody></table>
            <h2>4. {t('ws.openPoints')}</h2><p>{open.slice(0, 3).map(o => o.text + (o.owner ? ' (' + o.owner + ')' : '')).join(' · ') || '—'}</p>
            <h2>5. {t('ws.w.onto')}</h2><p>{promoted.slice(0, 8).map(x => x.term).join(' · ') || '—'}</p>
            <div className="foot"><span>{t('ws.w.generated')}</span><span>1 / …</span></div>
          </article>
        </div>
        <ExportBar pid={pid} sessionId={session.id} fmt={fmt} ownLogo={logo === 'own'} />
      </section>
    </div>
  )
}

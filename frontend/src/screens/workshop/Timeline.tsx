// Frise d'événements (L58, maquette 3) : les post-it « événement » dans l'ordre du mur (gauche à droite), et les choses
// manipulées qui en ressortent, une ligne de vie par chose ; une chose absente du glossaire est signalée (pointillé orange)
// avec « Au glossaire » pour le scribe. Données : GET …/board/timeline (CONTRACTS §22).
import { useMemo } from 'react'
import { useI18n } from '../../i18n'
import { Icon } from '../../kit'
import { FetchNote } from './common'
import { useWorkshopFetch } from './live'
import { norm } from './logic'
import { NATURE_ICON, type Act } from './Board'
import { bindId } from './boardWrites'
import * as vp from './viewPatches'
import { wapi, type Session, type Term, type Timeline as TL } from './wapi'

/** Choses de la frise regroupées par mot (pluriel et accents ignorés) : colonnes des événements qui les touchent. */
export function thingLines(tl: TL): { key: string; text: string; inGlossary: boolean; cols: number[] }[] {
  const by = new Map<string, { key: string; text: string; inGlossary: boolean; cols: number[] }>()
  tl.events.forEach((e, i) => {
    for (const th of e.things) {
      const k = norm(th.text)
      const o = by.get(k) ?? { key: k, text: th.text, inGlossary: th.in_glossary, cols: [] }
      if (!o.cols.includes(i)) o.cols.push(i)
      o.inGlossary = o.inGlossary || th.in_glossary
      by.set(k, o)
    }
  })
  return [...by.values()].sort((a, b) => b.cols.length - a.cols.length || a.cols[0] - b.cols[0])
}

export function TimelineView({ pid, session, rev, scribe, act, aside }: { pid: string; session: Session; rev: number; scribe: boolean; act: Act; aside?: React.ReactNode }) {
  const { t } = useI18n()
  const { data: tl, err, reload } = useWorkshopFetch(() => wapi.timeline(pid, session.id), pid + '/' + session.id, rev)
  const lines = useMemo(() => (tl ? thingLines(tl) : []), [tl])
  if (!tl) return <div className="ws-work-board"><FetchNote err={err} has={false} retry={() => void reload()} /></div>
  const n = tl.events.length
  const toGlossary = (text: string) => { const tmp = vp.newTmpId('t'); return act(async () => { const x = await wapi.create<Term>(pid, 'glossary', { term: text, status: 'heard', origin: { session_id: session.id } }); bindId(tmp, x.id); return x }, t('tl.added', { term: text }),
    { patch: vp.upsertTerm(vp.tmpTerm(tmp, text, session.id)), key: 'term:' + tmp, last: false, reconcile: (x: Term) => vp.upsertTerm(x) }) }
  const cols = `200px repeat(${Math.max(1, n)}, minmax(130px, 170px))`
  return (
    <div className="ws-work-board">
      <section className="card tl-card" aria-labelledby="tl-h" data-testid="tl-view">
        <FetchNote err={err} has retry={() => void reload()} />
        <div className="wb-tools"><h2 id="tl-h">{t('tl.title')}</h2><span className="muted" style={{ fontSize: 12 }}>{t('tl.sub')}</span><span className="grow" />
          <span className="wb-nat n-event"><span className="sw"><Icon name={NATURE_ICON.event} /></span>{t('wb.nature.event')} <b>{n}</b></span>
          <span className="wb-nat n-thing"><span className="sw"><Icon name={NATURE_ICON.thing} /></span>{t('wb.nature.thing')} <b>{lines.length}</b></span></div>
        {!n ? <div className="tl-empty muted">{t('tl.empty')}</div> : (
          <div className="tl-scroll">
            <div className="tl-grid" style={{ gridTemplateColumns: cols }} role="table" aria-label={t('tl.title')}>
              <div className="tl-lab" role="rowheader"><b>{t('tl.events')}</b><small>{t('tl.eventsSub')}</small></div>
              {tl.events.map((e, i) => (
                <div key={e.id} className="tl-ev" role="cell">
                  <div className="wb-pi n-event" data-testid="tl-event"><span className="nt"><Icon name={NATURE_ICON.event} />{t('wb.nature.event')} · {i + 1}</span><span className="tx">{e.text}</span></div>
                </div>))}
              <div className="tl-lab" role="rowheader" />
              <div className="tl-axis" style={{ gridColumn: `2 / span ${n}` }} aria-hidden="true">{tl.events.map(e => <i key={e.id} />)}</div>
              <div className="tl-lab tl-sec" role="rowheader" style={{ gridColumn: `1 / span ${n + 1}` }}><span className={'sw n-thing'} aria-hidden="true" /><b>{t('tl.things')}</b><small>{t('tl.thingsSub')}</small></div>
              {lines.map(l => {
                const a = Math.min(...l.cols), b = Math.max(...l.cols)
                return [
                  <div key={l.key + '-l'} className={'tl-lab tl-thing' + (l.inGlossary ? '' : ' missing')} role="rowheader"><span className="sw n-thing" aria-hidden="true" />{l.text}</div>,
                  <div key={l.key + '-r'} className={'tl-life' + (l.inGlossary ? '' : ' missing')} style={{ gridColumn: `2 / span ${n}`, gridTemplateColumns: `repeat(${n}, 1fr)` }}
                    role="cell" aria-label={t('tl.lifeLabel', { thing: l.text, n: l.cols.length })} data-testid="tl-life">
                    <span className="bar" style={{ gridColumn: `${a + 1} / ${b + 2}`, marginInline: `calc(100% / ${2 * (b - a + 1)})` }} />
                    {l.cols.map(c => <span key={c} className="pt" style={{ gridColumn: `${c + 1}` }} />)}
                  </div>]
              })}
            </div>
          </div>)}
      </section>
      <div className="ws-col wb-side">
        <section className="card" aria-labelledby="tl-s-h" data-testid="tl-things">
          <div className="hd"><h2 id="tl-s-h">{t('tl.outcome')}</h2><span className="grow" /><span className="muted" style={{ fontSize: 12 }}>{t('tl.outcomeSub')}</span></div>
          <ul className="tl-out">
            {lines.map(l => <li key={l.key} className={l.inGlossary ? '' : 'missing'}><span className="sw n-thing" aria-hidden="true" /><span className="grow">{l.text}</span>
              <span className="n">{t('tl.nEv', { n: l.cols.length })}</span>
              {l.inGlossary ? <span className="ok"><Icon name="book" />{t('wb.inGlossary')}</span>
                : <button type="button" className="btn sm" disabled={!scribe} onClick={() => void toGlossary(l.text)} data-testid="tl-to-glossary"><Icon name="book" />{t('tl.toGlossary')}</button>}</li>)}
            {!lines.length && <li className="muted">{t('tl.noThings')}</li>}
          </ul>
          {tl.missing_from_glossary.length > 0 && <p className="tl-warn" role="status"><Icon name="triangle-exclamation" />{t('tl.missing', { n: tl.missing_from_glossary.length })}</p>}
        </section>
        {aside}
      </div>
    </div>
  )
}

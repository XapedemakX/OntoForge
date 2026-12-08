// Vue participant sur PC portable (maquette 3) : suivre la séance, réagir, voter +1, proposer un terme ou une question, suivre
// ses propositions. Compte lecteur : tout passe par la file des contributions (niveau `contribute`), jamais dans le modèle.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useI18n } from '../../i18n'
import { Icon, useToast } from '../../kit'
import { Bump, Cov, StatusChip, errText } from './common'
import { REACT_ICON } from './BaDesk'
import { markerIds, REACTIONS, type Reaction } from './logic'
import { NeLegend, NeMark } from './Board'
import { wapi, type InboxView, type Session, type WorkshopView } from './wapi'

const NAME_KEY = 'of.ws.name'
const readName = () => { try { return localStorage.getItem(NAME_KEY) ?? '' } catch { return '' } }

export function Participant({ pid, view, inbox, session, reload, fresh, frozen = null, phaseLabel }: { pid: string; view: WorkshopView; inbox: InboxView | null; session: Session; reload: () => Promise<void>; fresh: { has: (id: string) => boolean }; frozen?: string | null; phaseLabel?: string }) {
  const { t } = useI18n()
  const toast = useToast()
  const [name, setName] = useState(readName)
  const [kind, setKind] = useState<'term' | 'question'>('term')
  const [text, setText] = useState(''), [detail, setDetail] = useState('')
  const [busy, setBusy] = useState(false)
  const maxText = kind === 'term' ? (view.limits.text?.term ?? 120) : (view.limits.text?.question ?? 500)
  const maxDetail = kind === 'term' ? (view.limits.text?.definition ?? 2000) : (view.limits.text?.sample_answer ?? 1000)
  const mine = inbox?.mine_votes ?? []
  const myVote = (id: string, k: 'vote' | 'reaction', r?: Reaction) => mine.find(m => m.target.id === id && m.kind === k && (k === 'vote' || m.reaction === r))

  // une proposition traitée depuis le dernier passage : on le dit
  const prev = useRef<Map<string, string> | null>(null)
  useEffect(() => {
    const now = new Map((inbox?.my_proposals ?? []).map(x => [x.id, x.status]))
    if (prev.current) for (const x of inbox?.my_proposals ?? []) {
      if (prev.current.get(x.id) === 'pending' && x.status !== 'pending') toast(t(x.status === 'accepted' ? 'ws.p.toastAccepted' : 'ws.p.toastRejected', { text: x.text ?? '' }), { ms: 5000 })
    }
    prev.current = now
  }, [inbox, t, toast])

  const disputed = markerIds(view.disagreement_markers).term
  const vote = async (target: { kind: 'term' | 'question'; id: string }, k: 'vote' | 'reaction', r?: Reaction) => {
    if (frozen) { toast(frozen, { ms: 5000 }); return }   // L60 : séance en pause ou close
    const m = myVote(target.id, k, r)
    try {
      if (m) await wapi.withdraw(pid, m.id)
      else await wapi.contribute(pid, { kind: k, target, session_id: session.id, ...(r ? { reaction: r } : {}), ...(name.trim() ? { name: name.trim() } : {}) })
      await reload()
    } catch (e) { toast(errText(e), { ms: 5000 }) }
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim() || !name.trim()) return
    setBusy(true)
    try {
      await wapi.contribute(pid, { kind, text: text.trim(), detail: detail.trim(), name: name.trim(), session_id: session.id })
      try { localStorage.setItem(NAME_KEY, name.trim()) } catch { /* indisponible */ }
      setText(''); setDetail(''); toast(t('ws.p.sent')); await reload()
    } catch (err) { toast(errText(err), { ms: 6000 }) } finally { setBusy(false) }
  }

  const f = session.focus
  const ft = f?.kind === 'term' ? view.glossary.find(x => x.id === f.id) : undefined
  const fq = f?.kind === 'question' ? view.questions.find(x => x.id === f.id) : undefined
  const fid = ft?.id ?? fq?.id
  const tl = fid ? view.votes[fid] : undefined
  const ftarget = ft ? { kind: 'term' as const, id: ft.id } : fq ? { kind: 'question' as const, id: fq.id } : null

  return (
    <div className="ws-pwork collab-keep" data-testid="ws-participant">
      <div className="ws-pmain">
        <section className="card ws-now" aria-live="polite" data-testid="ws-now">
          <div className="txt">
            <div className="ws-eyebrow"><Icon name="comments" /> {ftarget ? t('ws.discussing') : (phaseLabel ?? t('ws.phase.' + session.phase))}</div>
            <h1>{ft && disputed.has(ft.id) && <NeMark inline />}{ft?.term ?? fq?.text ?? session.title}</h1>
            {ft && disputed.has(ft.id) && <NeLegend />}
            {ft && <p>{ft.definition || t('ws.noDef')}</p>}
            {ft && (ft.synonyms.length > 0 || ft.not_confused_with) && <div className="muted" style={{ fontSize: 13, marginTop: 6 }}>
              {ft.synonyms.length > 0 && t('ws.aka', { list: ft.synonyms.join(', ') })}{ft.synonyms.length > 0 && ft.not_confused_with ? ' · ' : ''}{ft.not_confused_with && t('ws.notConf', { what: ft.not_confused_with })}</div>}
            {fq && <p className="muted">{fq.sample_answer && t('ws.sample', { a: fq.sample_answer })}</p>}
            {!ftarget && <p className="muted">{session.objective || t('ws.p.waitFocus')}</p>}
          </div>
          {ftarget && <div className="ws-react">
            <h2>{tl?.reactions ? t('ws.p.yourView') : t('ws.p.yourViewPrivate')}</h2>
            <div className="ws-rgrid">
              <button type="button" className="ws-rbtn plus" aria-pressed={!!myVote(ftarget.id, 'vote')} onClick={() => void vote(ftarget, 'vote')} data-testid="ws-plus1"><Icon name="thumbs-up" />{t('ws.p.plus1')}<Bump v={tl?.votes ?? 0} /></button>
              {/* D-L57-04 : les totaux de réactions ne s'affichent que si le BA les rend publics pour la séance */}
              {REACTIONS.map(r => <button key={r} type="button" className="ws-rbtn" aria-pressed={!!myVote(ftarget.id, 'reaction', r)} onClick={() => void vote(ftarget, 'reaction', r)}><Icon name={REACT_ICON[r]} />{t('ws.react.' + r)}{tl?.reactions ? <Bump v={tl.reactions[r] ?? 0} /> : null}</button>)}
            </div>
          </div>}
        </section>
        <div className="ws-plists">
          <section className="card fill" aria-labelledby="ws-pg-h" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
            <div className="hd"><h2 id="ws-pg-h">{t('ws.p.glossary')}</h2><span className="ws-count">{view.glossary.length}</span><span className="grow" />{disputed.size > 0 ? <NeLegend /> : <span className="muted" style={{ fontSize: 12 }}>{t('ws.p.kept')}</span>}</div>
            <div className="bd" style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '2px 6px' }}>
              <ul className="ws-items" data-testid="ws-p-glossary">
                {view.glossary.map(x => {
                  const pressed = !!myVote(x.id, 'vote')
                  return (
                    <li key={x.id} className={fresh.has(x.id) ? 'ws-fresh ws-arrive' : undefined}>
                      <span className="t"><b>{disputed.has(x.id) && <NeMark inline />}{x.term}{disputed.has(x.id) && <span className="sr"> · {t('ne.label')}</span>}</b><small>{x.definition || t('ws.noDef')}</small></span>
                      <StatusChip s={x.status} />
                      <button type="button" className="ws-vote" aria-pressed={pressed} aria-label={t('ws.p.voteFor', { what: x.term })} onClick={() => void vote({ kind: 'term', id: x.id }, 'vote')}><Icon name="thumbs-up" /><Bump v={view.votes[x.id]?.votes ?? 0} /></button>
                    </li>)
                })}
                {!view.glossary.length && <li className="muted">{t('ws.glossaryEmpty')}</li>}
              </ul>
            </div>
          </section>
          <section className="card fill" aria-labelledby="ws-pq-h" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
            <div className="hd"><h2 id="ws-pq-h">{t('ws.questions')}</h2><span className="ws-count">{view.questions.length}</span><span className="grow" /><span className="muted" style={{ fontSize: 12 }}>{t('ws.p.voteHint')}</span></div>
            <div className="bd" style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '2px 6px' }}>
              <ul className="ws-items">
                {view.questions.map(q => (
                  <li key={q.id} className={'q' + (fresh.has(q.id) ? ' ws-fresh ws-arrive' : '')}>
                    <Cov level={q.level} short />
                    <span className="t"><b>{q.text}</b><small>{t('ws.covLong.' + q.level)}</small></span>
                    <button type="button" className="ws-vote" aria-pressed={!!myVote(q.id, 'vote')} aria-label={t('ws.p.voteFor', { what: q.text })} onClick={() => void vote({ kind: 'question', id: q.id }, 'vote')}><Icon name="thumbs-up" /><Bump v={view.votes[q.id]?.votes ?? 0} /></button>
                  </li>))}
                {!view.questions.length && <li className="muted">{t('ws.questionsEmpty')}</li>}
              </ul>
            </div>
          </section>
        </div>
      </div>
      <aside className="ws-col">
        <section className="card ws-prop" aria-labelledby="ws-pp-h">
          <div className="hd"><h2 id="ws-pp-h">{t('ws.p.propose')}</h2><span className="grow" /><span className="muted" style={{ fontSize: 12 }}>{t('ws.p.scribeDecides')}</span></div>
          <form className="bd" onSubmit={submit} data-testid="ws-propose">
            {frozen && <p className="notice soon ws-frozen" role="status"><Icon name="circle-pause" />{frozen}</p>}
            <fieldset className="ws-fs" disabled={!!frozen}>
            <label className="f"><span>{t('ws.p.firstName')}</span><input type="text" value={name} onChange={e => setName(e.target.value)} maxLength={60} required autoComplete="given-name" data-testid="ws-p-name" /></label>
            <div className="seg" role="group" aria-label={t('ws.p.kind')} style={{ alignSelf: 'flex-start' }}>
              <button type="button" aria-pressed={kind === 'term'} onClick={() => setKind('term')}>{t('ws.p.aTerm')}</button>
              <button type="button" aria-pressed={kind === 'question'} onClick={() => setKind('question')}>{t('ws.p.aQuestion')}</button>
            </div>
            <label className="f"><span>{kind === 'term' ? t('ws.p.termLabel') : t('ws.p.questionLabel')}</span>
              <input type="text" value={text} onChange={e => setText(e.target.value)} maxLength={maxText} required data-testid="ws-p-text" /></label>
            <label className="f"><span>{kind === 'term' ? t('ws.p.defLabel') : t('ws.p.sampleLabel')}</span>
              <textarea value={detail} onChange={e => setDetail(e.target.value)} maxLength={maxDetail} rows={3} data-testid="ws-p-detail" /></label>
            <span className="ws-cnt" aria-live="polite">{detail.length} / {maxDetail}</span>
            <div className="row" style={{ flexWrap: 'wrap' }}><button className="btn primary" type="submit" disabled={busy || !text.trim() || !name.trim()} data-testid="ws-p-send"><Icon name="paper-plane" />{t('ws.p.send')}</button>
              <small className="muted">{t('ws.p.privacy')}</small></div>
            </fieldset>
          </form>
        </section>
        <section className="card fill" aria-labelledby="ws-pm-h" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>
          <div className="hd"><h2 id="ws-pm-h">{t('ws.p.mine')}</h2></div>
          <div className="bd" style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 0 }}>
            <ul className="ws-mine" aria-live="polite" data-testid="ws-p-mine">
              {[...(inbox?.my_proposals ?? [])].reverse().map(x => (
                <li key={x.id} className={x.status === 'accepted' && fresh.has(x.result_id ?? '') ? 'ws-fresh' : undefined} data-status={x.status}>
                  <b>{x.text}</b>
                  <span className={'s ' + x.status}><Icon name={x.status === 'accepted' ? 'check' : x.status === 'rejected' ? 'xmark' : 'hourglass-half'} />{t('ws.p.st.' + x.status)}</span>
                  {x.reason && <span className="muted" style={{ fontSize: 12 }}>« {x.reason} »</span>}
                  {x.status === 'pending' && <button type="button" className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => void (async () => { try { await wapi.withdraw(pid, x.id); await reload() } catch (e) { toast(errText(e)) } })()}>{t('ws.p.withdraw')}</button>}
                </li>))}
              {!(inbox?.my_proposals ?? []).length && <li className="muted" style={{ border: 0 }}>{t('ws.p.mineEmpty')}</li>}
            </ul>
          </div>
        </section>
      </aside>
    </div>
  )
}

// L77 : prototype « Devinette » (Akinator). Questions fermées, une à la fois, calculées par le serveur (gain d'information) ;
// fil des réponses modifiables, retour, SPARQL équivalent, reprise en recherche guidée. Rien ici ne touche aux autres onglets.
import { ObjLink } from '../ObjectPanel'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, Icon, Krakie } from '../../../kit'
import type { Pose } from '../../../krakie/Krakie'
import { useMobile } from '../../../shell/sidePref'
import { useT } from '../../../i18n'
import type { Guided, RootClass } from '../qapi'
import { step, type Cand, type Source, type StepResult } from './api'
import { change, keyAnswer, pop, push, qRef, rewindBefore, type Ans, type AnswerIn } from './logic'
import './akinator.css'

const ICON: Record<Ans, string> = { yes: 'check', no: 'xmark', unknown: 'circle-question' }

export function Akinator({ pid, lang, version, roots, source, onGuided }: {
  pid: string; lang: string; version?: string; roots: RootClass[]; source: Source & { label: string }
  onGuided?: (g: Guided) => void
}) {
  const t = useT()
  const mob = useMobile()
  const { label: _label, ...src } = source
  const [cls, setCls] = useState('')
  const [answers, setAnswers] = useState<AnswerIn[]>([])
  const [res, setRes] = useState<StepResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [started, setStarted] = useState(false)
  const seq = useRef(0)
  const root = useRef<HTMLDivElement>(null)
  const srcKey = JSON.stringify(src)

  useEffect(() => { if (!cls && roots.length) setCls((roots.find(r => (r.known ?? 0) > 0) ?? roots[0]).iri) }, [roots, cls])
  const run = useCallback(async (c: string, a: AnswerIn[], refresh = false) => {
    const n = ++seq.current
    setBusy(true); setErr(null)
    try {
      const r = await step(pid, c, a, lang, JSON.parse(srcKey) as Source, refresh)
      if (n === seq.current) setRes(r)
    } catch (e) { if (n === seq.current) { setRes(null); setErr((e as Error).message) } } finally { if (n === seq.current) setBusy(false) }
  }, [pid, lang, srcKey])
  // un autre projet, une autre source ou une autre langue : on repart de zéro (aucune table gardée côté écran)
  useEffect(() => { seq.current++; setStarted(false); setAnswers([]); setRes(null); setErr(null); setBusy(false) }, [pid, srcKey, version])
  useEffect(() => { if (started) void run(cls, answers) }, [lang]) // eslint-disable-line react-hooks/exhaustive-deps

  // un bouton désactivé pendant le calcul perd le focus : on le rend à la zone pour que les touches continuent de marcher
  useEffect(() => {
    const el = root.current; const on = (el?.getRootNode() as Document | ShadowRoot | undefined)?.activeElement   // vaut aussi dans un Shadow DOM (composant QGI)
    if (res && (!on || on === document.body)) el?.focus({ preventScroll: true })
  }, [res])
  const go = (a: AnswerIn[]) => { setAnswers(a); void run(cls, a) }
  const start = () => { setStarted(true); setAnswers([]); void run(cls, []) }
  const restart = () => { seq.current++; setStarted(false); setAnswers([]); setRes(null); setErr(null); setBusy(false) }
  const reply = (a: Ans) => { if (res?.question && !busy) go(push(answers, { q: qRef(res.question), a })) }
  const onKey = (e: React.KeyboardEvent) => {
    const el = e.target as HTMLElement
    if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return
    const a = keyAnswer(e.key); if (a && res?.state === 'question') { e.preventDefault(); reply(a) }
  }
  const lastGood = res && res.conflict != null ? res.conflict : null
  // Krakie : réflexion pendant le calcul, loupe quand une question attend, trophée quand c'est trouvé, inquiète sans candidat ni question utile
  const pose: Pose = !started ? 'accueil' : busy ? 'reflechit' : !res ? 'reflechit' : res.state === 'question' ? 'loupe' : res.state === 'found' || res.state === 'few' ? 'trophee' : 'inquiete'
  const state = !started ? 'hello' : busy ? 'busy' : res?.state ?? 'busy'
  const said = !started ? t('ak.hello') : busy && !res?.question ? t('ak.thinking') : res?.state === 'found' ? t('ak.found.one')
    : res?.state === 'few' ? t('ak.found.few', { n: res.candidates.length }) : res?.state === 'stuck' ? t('ak.stuck', { n: res.remaining })
    : res?.state === 'none' ? t('ak.none') : null

  return (
    <section className="ak" ref={root} tabIndex={-1} onKeyDown={onKey} data-testid="ak-root" data-state={state} aria-label={t('ak.title')}>
      <div className="ak-stage">
        <div className="ak-krakie" data-testid="ak-krakie" data-pose={pose}><Krakie pose={pose} size={mob ? 96 : 144} presence="dialog" /></div>
        <div className="ak-bubble" aria-live="polite" data-testid="ak-bubble">
          {res?.state === 'question' && res.question
            ? <p className="ak-q" data-testid="ak-question"><span className="muted">{t('ak.qn', { n: answers.length + 1 })}</span><br />{res.question.text}</p>
            : <p className="ak-q" data-testid="ak-said">{said}</p>}
          {!started && <p className="muted ak-sub">{t('ak.intro')}</p>}
        </div>
      </div>
      {!started ? (
        <div className="ak-start">
          <label className="f"><span>{t('ak.class')}</span>
            <select value={cls} onChange={e => setCls(e.target.value)} data-testid="ak-class">
              {roots.map(r => <option key={r.iri} value={r.iri}>{r.label}{r.known ? ` (${r.known})` : ''}</option>)}
            </select></label>
          <Button variant="primary" icon="play" className="ak-big" disabled={!cls} onClick={start} data-testid="ak-start">{t('ak.start')}</Button>
          <small className="muted">{t('ak.source', { s: source.label })}</small>
        </div>
      ) : (
        <>
          <div className="ak-count" aria-live="polite" data-testid="ak-count">
            {res ? <><strong>{t('ak.left', { n: res.remaining, t: res.total })}</strong>{res.state === 'question' && res.est_questions > 0 && <span className="muted"> · {t('ak.est', { k: res.est_questions })}</span>}</> : busy ? t('ak.loading') : null}
          </div>
          {err && <div className="ak-err" role="alert" data-testid="ak-err"><Icon name="triangle-exclamation" /> {err}<div><Button size="sm" onClick={() => void run(cls, answers, true)}>{t('ak.retry')}</Button></div></div>}
          {res?.state === 'question' && res.question && (
            <div className="ak-btns" role="group" aria-label={t('ak.answer')} aria-busy={busy}>
              {(['yes', 'no', 'unknown'] as Ans[]).map(a => (
                <button key={a} type="button" className={'ak-btn ' + a} disabled={busy} onClick={() => reply(a)} data-testid={'ak-' + a}>
                  <Icon name={ICON[a]} /><span>{t('ak.' + a)}</span><kbd>{a === 'yes' ? 'O' : a === 'no' ? 'N' : '?'}</kbd>
                </button>))}
            </div>)}
          {res && res.state === 'none' && (
            <div className="ak-card ak-none" data-testid="ak-none">
              {lastGood != null && <Button icon="rotate-left" onClick={() => go(rewindBefore(answers, lastGood))}>{t('ak.none.back', { n: lastGood + 1 })}</Button>}
            </div>)}
          {res && res.state !== 'question' && res.state !== 'none' && (
            <div className="ak-card ak-found" data-testid={'ak-' + res.state}>
              <ul className="ak-cands">{res.candidates.map(c => <CandCard key={c.iri} c={c} t={t} />)}</ul>
            </div>)}
          <div className="ak-nav">
            <Button icon="rotate-left" disabled={busy || answers.length === 0} onClick={() => go(pop(answers))} data-testid="ak-back">{t('ak.back')}</Button>
            <Button variant="ghost" icon="arrows-rotate" onClick={restart} data-testid="ak-restart">{t('ak.restart')}</Button>
            <Button variant="ghost" icon="database" disabled={busy} onClick={() => void run(cls, answers, true)} title={t('ak.refresh.tip')}>{t('ak.refresh')}</Button>
          </div>
          {res && res.answers.length > 0 && (
            <details className="ak-thread" open data-testid="ak-thread">
              <summary>{t('ak.thread', { n: res.answers.length })}</summary>
              <ol>
                {res.answers.map((x, i) => (
                  <li key={i} className={res.conflict === i ? 'conflict' : ''}>
                    <span className="ak-tq">{x.q.text}</span>
                    <span className="ak-tr muted">{t('ak.left.short', { n: x.remaining })}</span>
                    <span className="ak-chg" role="group" aria-label={t('ak.change', { n: i + 1 })}>
                      {(['yes', 'no', 'unknown'] as Ans[]).map(a => (
                        <button key={a} type="button" aria-pressed={x.a === a} disabled={busy} onClick={() => x.a !== a && go(change(answers, i, a))} data-testid={`ak-chg-${i}-${a}`}>{t('ak.' + a)}</button>))}
                    </span>
                  </li>))}
              </ol>
            </details>)}
          {res?.sparql && (
            <details className="ak-sparql" data-testid="ak-sparql">
              <summary>{t('ak.sparql')}</summary>
              <pre className="mono">{res.sparql}</pre>
              {res.inexpressible.length > 0 && <p className="muted">{t('ak.partial', { n: res.inexpressible.length })}</p>}
              {onGuided && res.guided && <Button icon="diagram-project" onClick={() => onGuided(res.guided!)} data-testid="ak-to-guided">{t('ak.guided')}</Button>}
            </details>)}
        </>)}
    </section>
  )
}

function CandCard({ c, t }: { c: Cand; t: ReturnType<typeof useT> }) {
  return (
    <li className="ak-cand" data-testid="ak-cand" data-iri={c.iri}>
      <strong><ObjLink iri={c.iri} label={c.label}>{c.label}</ObjLink></strong>
      {c.types.length > 0 && <span className="muted"> · {c.types.join(', ')}</span>}
      {c.props.length > 0 ? <dl>{c.props.map((p, i) => <div key={i}><dt>{p.label}</dt><dd>{p.values.join(' ; ')}</dd></div>)}</dl> : <p className="muted">{t('ak.noprops')}</p>}
    </li>)
}

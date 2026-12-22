// Devinette : questions fermées, une à la fois (gain d'information), sur les individus d'une classe lus par le `runner` (lecture
// seule, endpoint choisi). Logique et chargement : @qgi/core (guess.ts, guessload.ts). La partie (`Game`) est tenue par App pour
// survivre à un changement d'onglet. Aucune donnée insérée comme HTML.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import {
  GUESS_MAX_ANSWERS, GUESS_MAX_CANDIDATES, GuessError, buildGuessTable, guessFeatures, guessStep, guessToGuided, toSparql,
  type GuessAnswer, type GuessDescription, type GuessReply, type GuessTable,
} from '@qgi/core'
import { detail } from '../events.js'
import { toRunError } from '../run.js'
import { useQgi } from './context.js'
import { Icon, type IconName } from './icons.js'

/** Partie en cours ; `table` null : écran de départ. `key` = source, classe et langue des libellés de la table. */
export interface Game { cls: string; table: GuessTable | null; key: string; answers: GuessAnswer[] }
export const NO_GAME: Game = { cls: '', table: null, key: '', answers: [] }

const REPLIES: readonly GuessReply[] = ['yes', 'no', 'unknown']
const ICON: Record<GuessReply, IconName> = { yes: 'check', no: 'close', unknown: 'question' }
const KEY: Record<GuessReply, string> = { yes: 'O', no: 'N', unknown: '?' }

/** o / y = oui, n = non, ? (ou s) = je ne sais pas. */
function keyReply(key: string): GuessReply | null {
  const k = key.toLowerCase()
  if (k === 'o' || k === 'y') return 'yes'
  if (k === 'n') return 'no'
  return k === '?' || k === 's' ? 'unknown' : null
}

export function GuessMode({ game, setGame }: { game: Game; setGame: (g: Game) => void }) {
  const { t, vocab, uiLang, labelsLang, runner, endpointId, cfg, emit, uid, openQuery } = useQgi()
  const [loading, setLoading] = useState<{ loaded: number; total: number | null } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const ctl = useRef<AbortController | null>(null)
  const rootRef = useRef<HTMLElement>(null)
  useEffect(() => () => ctl.current?.abort(), [])

  const classes = useMemo(() => [...vocab.classes.values()]
    .map((c) => ({ iri: c.iri, label: vocab.label(c.iri), known: c.known_individuals ?? 0 }))
    .sort((a, b) => b.known - a.known || a.label.localeCompare(b.label, uiLang)), [vocab, uiLang])
  const cls = classes.some((c) => c.iri === game.cls) ? game.cls : classes[0]?.iri ?? ''
  const key = JSON.stringify([endpointId, cls, labelsLang])
  const table = game.table && game.key === key ? game.table : null
  const answers = table ? game.answers : []

  // autre source ou autre langue des libellés : la table lue ne vaut plus
  useEffect(() => { ctl.current?.abort(); setLoading(null); setError(null) }, [endpointId, labelsLang])

  const stop = () => { ctl.current?.abort(); setLoading(null) }
  const load = async (keep: GuessAnswer[]) => {
    ctl.current?.abort()
    const c = new AbortController()
    ctl.current = c
    setError(null)
    setLoading({ loaded: 0, total: null })
    try {
      const tb = await buildGuessTable(vocab, cls, runner.asExecutor(endpointId), {
        lang: labelsLang, signal: c.signal, timeoutMs: cfg.limits.timeout_s * 1000,
        onProgress: (p) => { if (!c.signal.aborted) setLoading(p) },
      })
      if (c.signal.aborted) return
      setGame({ cls, table: tb, key, answers: keep })
      setLoading(null)
    } catch (e) {
      if (c.signal.aborted) return
      const err = toRunError(e)
      setLoading(null)
      if (!err) return
      const message = e instanceof GuessError ? t(`qgi.guess.err.${e.reason}`, { max: GUESS_MAX_CANDIDATES }) : t(`qgi.err.${err.code}`)
      setError(message)
      emit('qgi-error', detail.error(null, err.code, message, err.status))
    }
  }

  const out = useMemo(() => (table ? guessStep(table, answers, uiLang) : null), [table, answers, uiLang])
  const query = useMemo(() => {
    if (!table || !answers.length) return null
    const { guided, skipped } = guessToGuided(cls, answers, table, guessFeatures(vocab, cls).subs.length > 0)
    try {
      return { guided, skipped: skipped.length, sparql: toSparql(guided, vocab) }
    } catch {
      return null
    }
  }, [table, answers, cls, vocab])
  useEffect(() => {
    if (query) emit('qgi-query-change', detail.queryChange({ mode: 'guess', tree: query.guided, sparql: query.sparql }))
  }, [query]) // eslint-disable-line react-hooks/exhaustive-deps

  // le bouton activé disparaît avec l'état : le focus revient à la zone pour que les touches continuent de marcher
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    const el = rootRef.current
    const active = (el?.getRootNode() as Document | ShadowRoot | undefined)?.activeElement
    if (out && el && (!active || active === document.body)) el.focus({ preventScroll: true })
  }, [out])

  const go = (a: GuessAnswer[]) => setGame({ cls, table, key, answers: a })
  const reply = (a: GuessReply) => {
    const x = out?.question
    if (x && answers.length < GUESS_MAX_ANSWERS) go([...answers, { q: { k: x.k, p: x.p, v: x.v }, a }])
  }
  const onKey = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName
    if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(tag)) return
    const a = keyReply(e.key)
    if (a && out?.state === 'question') { e.preventDefault(); reply(a) }
  }
  const restart = () => { stop(); setError(null); setGame({ ...NO_GAME, cls }) }

  const said = !out ? '' : out.state === 'found' ? t('qgi.guess.found') : out.state === 'few' ? t('qgi.guess.few', { n: out.remaining })
    : out.state === 'stuck' ? t('qgi.guess.stuck', { n: out.remaining }) : out.state === 'none' ? t(out.total ? 'qgi.guess.none' : 'qgi.guess.empty') : ''

  return (
    <section className="qgi-guess" ref={rootRef} tabIndex={-1} onKeyDown={onKey} aria-label={t('qgi.mode.guess')} data-testid="qgi-guess"
      data-state={loading ? 'loading' : out?.state ?? 'start'}>
      {error && <p className="qgi-notice qgi-error" role="alert" data-testid="qgi-guess-error"><Icon name="alert" /> <span>{error}</span></p>}
      {!table && !loading && (
        <div className="qgi-guess-start">
          <p className="qgi-guess-intro"><Icon name="question" size={28} /><span>{t('qgi.guess.intro')}</span></p>
          {!classes.length && <p className="qgi-notice qgi-warn">{t('qgi.guess.noclass')}</p>}
          {!runner.ready && <p className="qgi-notice qgi-warn" role="status">{t('qgi.guess.nosource')}</p>}
          <label className="qgi-field"><span>{t('qgi.guess.class')}</span>
            <select value={cls} onChange={(e) => { setError(null); setGame({ ...NO_GAME, cls: e.target.value }) }} data-testid="qgi-guess-class">
              {classes.map((c) => <option key={c.iri} value={c.iri}>{c.label}{c.known > 0 ? ` (${c.known})` : ''}</option>)}
            </select></label>
          <button type="button" className="qgi-btn qgi-primary" disabled={!cls || !runner.ready} onClick={() => void load([])} data-testid="qgi-guess-start">
            <Icon name="play" /><span>{t('qgi.guess.start')}</span></button>
        </div>
      )}
      {loading && (
        <div className="qgi-guess-start">
          <p role="status">{t('qgi.guess.loading')} {loading.total !== null && t('qgi.guess.progress', { n: loading.loaded, total: loading.total })}</p>
          {loading.total !== null && loading.total > 0 && <progress max={loading.total} value={loading.loaded} aria-label={t('qgi.guess.loading')} />}
          <button type="button" className="qgi-btn" onClick={stop} data-testid="qgi-guess-cancel"><Icon name="close" /><span>{t('qgi.cancel')}</span></button>
        </div>
      )}
      {table && out && !loading && (
        <>
          <p className="qgi-guess-count qgi-small" aria-live="polite" data-testid="qgi-guess-count">
            <b>{t('qgi.guess.left', { n: out.remaining, total: out.total })}</b>
            {out.state === 'question' && out.est_questions > 0 && <span className="qgi-muted"> · {t('qgi.guess.est', { k: out.est_questions })}</span>}
          </p>
          <div aria-live="polite" aria-atomic="true">
            {out.question ? (
              <div className="qgi-guess-q">
                <span className="qgi-muted qgi-small">{t('qgi.guess.qn', { n: answers.length + 1 })}</span>
                <p data-testid="qgi-guess-question">{out.question.text}</p>
              </div>
            ) : <p className="qgi-guess-said" data-testid="qgi-guess-said">{said}</p>}
          </div>
          {out.question && (
            <>
              <div className="qgi-guess-btns" role="group" aria-label={t('qgi.guess.answer')} aria-describedby={`${uid}-guess-keys`}>
                {REPLIES.map((a) => (
                  <button key={a} type="button" className={'qgi-btn' + (a === 'yes' ? ' qgi-primary' : '')} onClick={() => reply(a)} data-testid={`qgi-guess-${a}`}>
                    <Icon name={ICON[a]} /><span>{t(`qgi.guess.${a}`)}</span><kbd className="qgi-kbd-help" aria-hidden="true">{KEY[a]}</kbd></button>
                ))}
              </div>
              <p id={`${uid}-guess-keys`} className="qgi-muted qgi-small qgi-kbd-help">{t('qgi.guess.keys')}</p>
            </>
          )}
          {out.state === 'none' && out.conflict !== null && (
            <button type="button" className="qgi-btn" onClick={() => go(answers.slice(0, out.conflict!))} data-testid="qgi-guess-rewind">
              <Icon name="refresh" /><span>{t('qgi.guess.none.back', { n: out.conflict + 1 })}</span></button>
          )}
          {out.candidates.length > 0 && (
            <ul className="qgi-cards qgi-guess-cands">{out.candidates.map((c) => <Candidate key={c.iri} c={c} empty={t('qgi.guess.noprops')} />)}</ul>
          )}
          <div className="qgi-guess-nav">
            <button type="button" className="qgi-btn" disabled={!answers.length} onClick={() => go(answers.slice(0, -1))} data-testid="qgi-guess-back">
              <Icon name="chevronRight" /><span>{t('qgi.guess.back')}</span></button>
            <button type="button" className="qgi-btn" onClick={restart} data-testid="qgi-guess-restart"><Icon name="close" /><span>{t('qgi.guess.restart')}</span></button>
            <button type="button" className="qgi-btn" onClick={() => void load(answers)} data-testid="qgi-guess-refresh"><Icon name="refresh" /><span>{t('qgi.guess.refresh')}</span></button>
          </div>
          {out.answers.length > 0 && (
            <details className="qgi-fold" open data-testid="qgi-guess-thread">
              <summary><Icon name="chevronRight" /><span>{t('qgi.guess.thread', { n: out.answers.length })}</span></summary>
              <ol className="qgi-guess-thread">
                {out.answers.map((x, i) => (
                  <li key={i} className={out.conflict === i ? 'qgi-negated' : undefined}>
                    <span className="qgi-guess-tq">{x.q.text}</span>
                    <span className="qgi-muted qgi-small">{t('qgi.guess.left.short', { n: x.remaining })}</span>
                    <span className="qgi-guess-chg" role="group" aria-label={t('qgi.guess.change', { n: i + 1 })}>
                      {REPLIES.map((a) => (
                        <button key={a} type="button" className={'qgi-btn' + (x.a === a ? ' qgi-on' : '')} aria-pressed={x.a === a}
                          onClick={() => { if (x.a !== a) go(answers.map((y, j) => (j === i ? { ...y, a } : y))) }} data-testid={`qgi-guess-chg-${i}-${a}`}>
                          {t(`qgi.guess.${a}`)}</button>
                      ))}
                    </span>
                  </li>
                ))}
              </ol>
            </details>
          )}
          {query && (
            <div className="qgi-out">
              <details className="qgi-fold" data-testid="qgi-guess-sparql">
                <summary><Icon name="chevronRight" /><Icon name="code" /><span>{t('qgi.guess.sparql')}</span></summary>
                <div className="qgi-fold-body">
                  <pre className="qgi-code qgi-code-out" tabIndex={0} aria-label={t('qgi.guess.sparql')}>{query.sparql}</pre>
                  {query.skipped > 0 && <p className="qgi-muted qgi-small">{t('qgi.guess.partial', { n: query.skipped })}</p>}
                </div>
              </details>
              {cfg.modes.includes('guided') && (
                <button type="button" className="qgi-btn" onClick={() => openQuery({ tree: query.guided })} data-testid="qgi-guess-open">
                  <Icon name="arrowRight" /><span>{t('qgi.guess.open')}</span></button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}

function Candidate({ c, empty }: { c: GuessDescription; empty: string }) {
  return (
    <li className="qgi-card" data-testid="qgi-guess-cand" data-iri={c.iri}>
      <b>{c.label}</b>{c.types.length > 0 && <span className="qgi-muted"> · {c.types.join(', ')}</span>}
      {c.props.length > 0
        ? <dl>{c.props.map((p, i) => <div key={i} className="qgi-card-row"><dt>{p.label}</dt><dd>{p.values.join(' ; ')}</dd></div>)}</dl>
        : <p className="qgi-muted">{empty}</p>}
    </li>
  )
}

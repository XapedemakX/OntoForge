// L65 : barre de recherche en langage naturel (déterministe) : autocomplétion, mots reconnus surlignés, résultats en direct en option.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, Icon, Krakie } from '../../kit'
import { useT } from '../../i18n'
import { CodeEditor } from '../../ui'
import { useVocab, searchApi, type SearchAnalysis, type SearchToken } from '../../lib/vocabApi'
import { useVocabCombo, VocabList } from '../../lib/VocabCombo'
import { clampDelay, DELAY_MAX, DELAY_MIN, DELAY_STEP, loadLivePrefs, saveLivePrefs } from '../../lib/vocabComplete'
import { Results } from './Results'
import { qapi, type Guided, type InlineOrLocal, type NlResult, type RunResult } from './qapi'
import { ApiError } from '../../api'

type Analysis = SearchAnalysis<Guided, RunResult> & { text: string }
const MAX = 300

export function SearchBar({ pid, lang, version, endpointId, inline, hasEndpoint, onGuided, onSparql, onAssistant }: {
  pid: string; lang: string; version?: string; endpointId: string | null; inline: InlineOrLocal | null; hasEndpoint: boolean
  onGuided: (g: Guided) => void; onSparql: (s: string) => void; onAssistant: (r: NlResult) => void
}) {
  const t = useT()
  const [text, setText] = useState('')
  const [prefs, setPrefs] = useState(loadLivePrefs)
  const [an, setAn] = useState<Analysis | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [res, setRes] = useState<RunResult | null>(null)
  const [runErr, setRunErr] = useState<string | null>(null)
  const [ran, setRan] = useState(false)
  const [ai, setAi] = useState<'idle' | 'busy' | 'down'>('idle')
  const ref = useRef<HTMLInputElement>(null)
  const ctl = useRef<AbortController | null>(null)
  const items = useVocab(pid, lang, version)
  const combo = useVocabCombo({ items, value: text, setValue: setText, ref })
  useEffect(() => saveLivePrefs(prefs), [prefs])
  const ep = inline ? { endpoint: inline } : endpointId ? { endpoint_id: endpointId } : {}
  const epKey = JSON.stringify(ep)

  /** Analyse (et exécution si `run`) ; la requête précédente est annulée. */
  const go = useCallback(async (q: string, run: boolean) => {
    ctl.current?.abort()
    if (!q.trim()) { setAn(null); setRes(null); setRunErr(null); setErr(null); return }
    const c = new AbortController(); ctl.current = c
    setBusy(true); setErr(null)
    try {
      const body = { text: q.slice(0, MAX), lang, ...(run ? ep : {}) }
      const a = run ? await searchApi.live<Guided, RunResult>(pid, body, c.signal) : await searchApi.parse<Guided, RunResult>(pid, body, c.signal)
      if (c.signal.aborted) return
      setAn({ ...a, text: q })
      if (run) { setRan(true); setRes(a.result ?? null); setRunErr(a.run_error ? a.run_error.message : null) }
    } catch (e) {
      if ((e as Error).name === 'AbortError' || c.signal.aborted) return
      setErr((e as ApiError).message)
    } finally { if (!c.signal.aborted) setBusy(false) }
  }, [pid, lang, epKey]) // eslint-disable-line react-hooks/exhaustive-deps

  // anti-rebond : analyse à chaque pause de frappe ; exécution seulement si « Résultats en direct » est coché
  useEffect(() => {
    const h = window.setTimeout(() => void go(text, prefs.live && hasEndpoint), prefs.delay)
    return () => window.clearTimeout(h)
  }, [text, prefs.live, prefs.delay, go, hasEndpoint])
  useEffect(() => () => ctl.current?.abort(), [])

  const askAssistant = async () => {
    if (!text.trim()) return
    setAi('busy')
    try { const r = await qapi.nl(pid, text.trim()); onAssistant(r); setAi('idle') }
    catch (e) { const a = e as ApiError; setAi(a.status === 404 || a.status === 501 || a.status === 0 ? 'down' : 'idle'); if (a.status !== 404 && a.status !== 501) setErr(a.message) }
  }

  return (
    <section className="qsearch" aria-label={t('qs.title')} data-tour="q-nl" data-testid="qsearch">
      <form className="qs-form" onSubmit={e => { e.preventDefault(); void go(text, hasEndpoint) }}>
        <span className="qnl-k" aria-hidden="true"><Krakie pose={busy ? 'reflechit' : 'loupe'} size={32} float={false} /></span>
        <div className="vc-wrap qs-input">
          <input ref={ref} type="search" value={text} maxLength={MAX} placeholder={t('qs.ph')} aria-label={t('qs.title')} aria-describedby="qs-help"
            data-testid="qs-input" autoComplete="off" spellCheck={false} {...combo.inputProps}
            onChange={e => combo.onChange(e.target.value, e.target.selectionStart)}
            onKeyDown={e => { combo.onKeyDown(e) }} />
          <VocabList combo={combo} />
        </div>
        <Button variant="primary" icon="play" type="submit" disabled={!text.trim() || !hasEndpoint} title={hasEndpoint ? undefined : t('q.noendpoint')}>{t('q.run')}</Button>
        <Button icon="wand-magic-sparkles" disabled={!text.trim() || ai === 'busy'} onClick={() => void askAssistant()} data-testid="qs-ai">{ai === 'busy' ? t('q.nl.busy') : t('qs.ai')}</Button>
      </form>
      <div className="qs-opts">
        <label className="qt"><input type="checkbox" checked={prefs.live} onChange={e => setPrefs(p => ({ ...p, live: e.target.checked }))} data-testid="qs-live" />{t('qs.live')}</label>
        <label className={'qs-delay' + (prefs.live ? '' : ' off')}>
          <span>{t('qs.delay')}</span>
          <input type="range" min={DELAY_MIN} max={DELAY_MAX} step={DELAY_STEP} value={prefs.delay} disabled={!prefs.live} data-testid="qs-delay"
            aria-valuetext={t('qs.delay.ms', { n: prefs.delay })} onChange={e => setPrefs(p => ({ ...p, delay: clampDelay(e.target.value) }))} />
          <output aria-hidden="true">{t('qs.delay.ms', { n: prefs.delay })}</output>
        </label>
        <span id="qs-help" className="muted tiny">{t('qs.help')}</span>
      </div>
      {ai === 'down' && <div className="notice soon"><Icon name="hourglass-half" /><div>{t('qs.ai.down')}</div></div>}
      {err && <div className="notice error" role="alert">{err}</div>}
      {an && <Reading tokens={an.tokens} text={an.text} />}
      {an && an.unmatched.length > 0 && <p className="qs-un" data-testid="qs-unmatched"><Icon name="circle-question" /> {t('qs.unmatched')} {an.unmatched.map(u => <mark key={u} className="qs-tok unknown">{u}</mark>)}</p>}
      {an && an.notes.length > 0 && <ul className="qs-notes">{an.notes.map((n, i) => <li key={i} className="muted">{n}</li>)}</ul>}
      {an?.sparql && (
        <div className="qs-out">
          <div className="qs-res">
            {(prefs.live || ran) && <Results res={res} busy={busy && (prefs.live || ran)} error={runErr} ranOnce={ran} />}
            {!prefs.live && !ran && <p className="muted qres-empty">{t('qs.idle')}</p>}
          </div>
          <div className="qs-code">
            <div className="qcode-hd"><b>SPARQL</b><span className="grow" />
              {an.guided && <Button size="sm" icon="diagram-project" onClick={() => onGuided(an.guided!)} data-testid="qs-to-guided">{t('qs.toGuided')}</Button>}
              <Button size="sm" icon="pen" onClick={() => onSparql(an.sparql!)} data-testid="qs-to-editor">{t('qs.toEditor')}</Button></div>
            <div className="qs-code-ed" data-testid="qs-sparql"><CodeEditor key={an.sparql.length + an.sparql.slice(-40)} value={an.sparql} readOnly filename="q.sparql" /></div>
          </div>
        </div>)}
    </section>
  )
}

/** Lecture de la phrase : chaque mot avec son rôle (classe, attribut, filtre…), les mots non reconnus marqués. */
function Reading({ tokens, text }: { tokens: SearchToken[]; text: string }) {
  const t = useT()
  if (!tokens.length) return null
  const out: ReactNode[] = []
  let pos = 0
  tokens.forEach((k, i) => {
    if (k.start > pos) out.push(<span key={'g' + i}>{text.slice(pos, k.start)}</span>)
    const tip = k.role === 'unknown' ? t('qs.role.unknown') : k.label ? `${t('qs.role.' + k.role)} : ${k.label}${k.use ? ' · ' + t('qs.use.' + k.use) : ''}` : t('qs.role.' + k.role)
    out.push(<mark key={i} className={`qs-tok ${k.role} ${k.use ?? ''}`} title={tip} aria-label={`${k.text} (${tip})`}>{k.text}</mark>)
    pos = k.end
  })
  if (pos < text.length) out.push(<span key="end">{text.slice(pos)}</span>)
  return <p className="qs-reading" data-testid="qs-reading" aria-label={t('qs.reading')}>{out}</p>
}

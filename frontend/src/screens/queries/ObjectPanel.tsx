// L100 : panneau « détails » d'un objet. Tout objet affiché par l'écran Requêtes (tableau, cartes, graphe, phrase, valeurs à cocher, Devinette)
// l'ouvre par `useOpenObject`. Les textes viennent de la base (données non fiables) : toujours rendus comme du texte.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button, Icon, IconButton } from '../../kit'
import { useI18n, useT } from '../../i18n'
import { copy, useToast } from '../../ui'
import { useMobile } from '../../shell/sidePref'
import { classIcon, classTone } from './classIcon'
import { qapi, type Guided } from './qapi'
import { rememberValueLabels, valueLabel } from './valueLabels'
import { commonType, follow, guidedFrom, showValue, sourceKey, splitLangs, stepKey, tail, type ObjAttr, type ObjCard, type ObjLinks, type ObjRef, type ObjSource, type ObjStep } from './objects'

interface Api { open: (iri: string, label?: string) => void; current: string | null }
const Ctx = createContext<Api | null>(null)
/** null hors de l'écran Requêtes : les composants partagés n'affichent alors aucun lien. */
export const useOpenObject = () => useContext(Ctx)

export interface ObjectTrail { trail: ObjStep[]; open: (s: ObjStep) => void; back: () => void; close: () => void }
/** Parcours d'objet en objet. Changer de projet ou de source le vide : un objet d'une autre base ne reste pas affiché. */
export function useObjectTrail(pid: string, source: ObjSource): ObjectTrail {
  const [trail, setTrail] = useState<ObjStep[]>([])
  const from = useRef<HTMLElement | null>(null)
  const key = pid + sourceKey(source)
  useEffect(() => setTrail([]), [key])
  const open = useCallback((s: ObjStep) => setTrail(t => { if (!t.length) from.current = active(); return follow(t, s) }), [])
  const back = useCallback(() => setTrail(t => t.slice(0, -1)), [])
  const close = useCallback(() => { setTrail([]); const f = from.current; if (f?.isConnected) requestAnimationFrame(() => f.focus({ preventScroll: true })) }, [])
  return useMemo(() => ({ trail, open, back, close }), [trail, open, back, close])
}
/** Élément actif, y compris dans un composant web (Shadow DOM). */
function active(): HTMLElement | null {
  let a = document.activeElement
  while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement
  return a as HTMLElement | null
}

/** Rend les objets des enfants cliquables ; `source` = la base d'où viennent les objets affichés. */
export function ObjectScope({ nav, source, children }: { nav: ObjectTrail; source: ObjSource; children: ReactNode }) {
  const key = sourceKey(source)
  const cur = nav.trail[nav.trail.length - 1]
  const v = useMemo<Api>(() => ({ open: (iri, label) => nav.open({ iri, label: label || valueLabel(iri) || tail(iri), source }), current: cur?.iri ?? null }), [nav.open, key, cur?.iri]) // eslint-disable-line react-hooks/exhaustive-deps
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>
}

/** Texte d'un objet, cliquable quand un panneau existe. */
export function ObjLink({ iri, label, children, className = '', title }: { iri: string; label?: string; children: ReactNode; className?: string; title?: string }) {
  const o = useOpenObject(); const t = useT()
  if (!o) return <>{children}</>
  return <button type="button" className={`qobj-a ${o.current === iri ? 'on' : ''} ${className}`} title={title ?? t('q.obj.open', { o: iri })} onClick={() => o.open(iri, label)} data-testid="qobj-link">{children}</button>
}

const memo = new Map<string, ObjCard>()   // retour instantané ; vidé à la fermeture du panneau
export function ObjectPanel({ pid, version, nav, onGuided }: { pid: string; version?: string; nav: ObjectTrail; onGuided?: (g: Guided) => void }) {
  const t = useT(); const { lang } = useI18n(); const toast = useToast(); const mob = useMobile()
  const step = nav.trail[nav.trail.length - 1]
  const prev = nav.trail[nav.trail.length - 2]
  const key = [pid, version ?? '', lang, stepKey(step)].join('|')
  const [read, setRead] = useState<{ key: string; card: ObjCard } | null>(null)
  const card = read?.key === key ? read.card : memo.get(key) ?? null   // jamais la fiche de l'objet précédent sous le nom du suivant
  const [err, setErr] = useState<string | null>(null)
  const [again, setAgain] = useState(0)
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    setErr(null)
    const hit = memo.get(key)
    if (hit) { setRead({ key, card: hit }); return }
    let live = true
    qapi.object(pid, { iri: step.iri, lang, ...step.source })
      .then(c => { if (memo.size > 60) memo.clear(); memo.set(key, c); if (live) { setRead({ key, card: c }); remember(c) } })
      .catch(e => { if (live) setErr((e as Error).message) })
    return () => { live = false }
  }, [key, again]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => memo.clear(), [])
  // chaque nouvel objet : haut du panneau et focus dessus (lecteur d'écran, clavier)
  useEffect(() => { box.current?.scrollTo({ top: 0 }); box.current?.focus({ preventScroll: true }) }, [key])
  const label = card?.found ? card.label : step.label
  const cls = card?.types[0]
  const guided = useMemo(() => (card && onGuided ? guidedFrom(card) : null), [card, !onGuided])
  const known = (x: { known: boolean }) => x.known
  const attrs = card?.attributes.filter(a => !(a.iri === LABEL && a.values.length === 1 && a.values[0].value === label)) ?? []
  const out = card?.links.filter(l => l.direction === 'out') ?? []
  const inc = card?.links.filter(l => l.direction === 'in') ?? []
  const rest = attrs.filter(a => !a.known).length + [...out, ...inc].filter(l => !l.known).length
  const links = (ls: ObjLinks[]) => ls.map(l => <LinkGroup key={key + l.direction + l.iri} pid={pid} lang={lang} step={step} g={l} />)

  return (
    <ObjectScope nav={nav} source={step.source}>
    <section className="qobj" ref={box} tabIndex={-1} role={mob ? 'dialog' : 'region'} aria-label={t('q.obj.title', { o: label })} aria-busy={!card && !err} data-testid="qobj"
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); nav.close() } }}>
      <header className="qobj-hd">
        <div className="qobj-bar">
          {prev ? <Button size="sm" variant="ghost" icon="arrow-left" onClick={nav.back} data-testid="qobj-back"><span className="qobj-prev">{valueLabel(prev.iri) ?? prev.label}</span></Button> : <b className="qobj-k">{t('q.obj.k')}</b>}
          <span className="grow" />
          <IconButton icon="xmark" label={t('q.obj.close')} onClick={nav.close} data-testid="qobj-close" />
        </div>
        <div className="qobj-id">
          <span className={`qobj-ic ${classTone(cls?.iri ?? step.iri)}`}><Icon name={classIcon(tail(cls?.iri ?? ''))} /></span>
          <div>
            <h2 data-testid="qobj-label">{label}</h2>
            {card && card.types.length > 0 && <p className="qobj-types">{card.types.map(x => <span key={x.iri} title={x.iri}>{x.label}</span>)}</p>}
          </div>
        </div>
        <p className="qobj-iri"><code title={step.iri}>{step.iri}</code>
          <IconButton icon="copy" label={t('q.obj.copy')} onClick={async () => toast((await copy(step.iri)) ? t('q.obj.copied') : t('q.copy.fail'))} /></p>
        {guided && <Button size="sm" icon="diagram-project" data-testid="qobj-guided" onClick={() => { rememberValueLabels([[step.iri, label]]); nav.close(); onGuided?.(guided) }}>{t('q.obj.guided')}</Button>}
      </header>
      {err && <div className="notice error" role="alert"><Icon name="circle-exclamation" /><div><b>{t('q.obj.err')}</b><div>{err}</div><Button size="sm" icon="rotate" onClick={() => setAgain(n => n + 1)}>{t('q.obj.retry')}</Button></div></div>}
      {!card && !err && <p className="muted" role="status"><Icon name="spinner" className="fa-spin" /> {t('q.obj.loading')}</p>}
      {card && !card.found && <p className="muted" data-testid="qobj-none">{t('q.obj.none')}</p>}
      {card && attrs.some(known) && <Part title={t('q.obj.attrs')}><dl className="qobj-dl">{attrs.filter(known).map(a => <Attr key={a.iri} a={a} lang={lang} />)}</dl></Part>}
      {card && card.facts_truncated && <p className="muted tiny">{t('q.obj.factsMore')}</p>}
      {out.some(known) && <Part title={t('q.obj.out')}>{links(out.filter(known))}</Part>}
      {inc.some(known) && <Part title={t('q.obj.in')}>{links(inc.filter(known))}</Part>}
      {card?.links_error && <div className="notice error" role="alert"><Icon name="circle-exclamation" /><div><b>{t('q.obj.linksErr')}</b><div>{card.links_error}</div></div></div>}
      {rest > 0 && <details className="qobj-rest" data-testid="qobj-rest" open={rest > 0 && !attrs.some(known) && !out.some(known) && !inc.some(known)}><summary>{t('q.obj.rest', { n: rest })}</summary>
        <p className="muted tiny">{t('q.obj.rest.why')}</p>
        <dl className="qobj-dl">{attrs.filter(a => !a.known).map(a => <Attr key={a.iri} a={a} lang={lang} />)}</dl>
        {links([...out, ...inc].filter(l => !l.known))}</details>}
      {card?.links_truncated && <p className="muted tiny">{t('q.obj.linksMore')}</p>}
    </section>
    </ObjectScope>
  )
}
const LABEL = 'http://www.w3.org/2000/01/rdf-schema#label'
const remember = (c: ObjCard) => rememberValueLabels([[c.iri, c.label] as const, ...c.links.flatMap(l => l.items.map(i => [i.iri, i.label] as const))])

function Part({ title, children }: { title: string; children: ReactNode }) {
  return <section className="qobj-part"><h3>{title}</h3>{children}</section>
}

const SHOW = 5
function Attr({ a, lang }: { a: ObjAttr; lang: string }) {
  const t = useT()
  const [all, setAll] = useState(false)
  const { main, other } = splitLangs(a.values, lang)
  const more = main.length + other.length - Math.min(main.length, SHOW)
  const vals = all ? [...main, ...other] : main.slice(0, SHOW)
  return (
    <div><dt title={a.iri}>{a.label}</dt>
      <dd>{vals.map((v, i) => <span key={i} className="qobj-v" title={v.value}>{showValue(v, lang, t('q.f.true'), t('q.f.false'))}{v.lang && (all || v.lang.split('-')[0] !== lang) && <sup>{v.lang}</sup>}</span>)}
        {more > 0 && <button type="button" className="qobj-more" aria-expanded={all} onClick={() => setAll(x => !x)}>{all ? t('q.obj.less') : t('q.obj.moreVals', { n: more })}</button>}</dd></div>
  )
}

/** Une relation : les premiers objets liés, puis la suite à la demande. */
function LinkGroup({ pid, lang, step, g }: { pid: string; lang: string; step: ObjStep; g: ObjLinks }) {
  const t = useT(); const o = useOpenObject()
  const [items, setItems] = useState<ObjRef[]>(g.items)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [end, setEnd] = useState(false)
  const live = useRef(true)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  const left = g.count - items.length
  const more = async () => {
    setBusy(true); setErr(null)
    try {
      const r = await qapi.objectPage(pid, { iri: step.iri, property: g.iri, direction: g.direction, offset: items.length, lang, ...step.source })
      if (!live.current) return
      const have = new Set(items.map(i => i.iri))
      setItems([...items, ...r.items.filter(i => !have.has(i.iri))]); setEnd(r.next === null)
      rememberValueLabels(r.items.map(i => [i.iri, i.label] as const))
    } catch (e) { if (live.current) setErr((e as Error).message) } finally { if (live.current) setBusy(false) }
  }
  const common = commonType(items)
  return (
    <div className="qobj-g" data-testid="qobj-group" data-iri={g.iri} data-dir={g.direction}>
      <h4 title={g.iri}>{g.direction === 'in'
        ? <>{common && <span>{common}</span>}<Icon name="arrow-right" /><b>{g.label}</b></>
        : <><b>{g.label}</b><Icon name="arrow-right" />{common && <span>{common}</span>}</>}
        <span className="qobj-n">{g.count + g.anonymous}</span></h4>
      <ul>{items.map(i => <li key={i.iri}><button type="button" className="qobj-i" title={i.iri} onClick={() => o?.open(i.iri, i.label)} data-testid="qobj-item">
        <span>{i.label}</span>{!common && i.type && <small className="muted">{i.type.label}</small>}<Icon name="chevron-right" /></button></li>)}</ul>
      {left > 0 && !end && <button type="button" className="qobj-more" disabled={busy} onClick={() => void more()} data-testid="qobj-more">{busy ? t('q.obj.loading') : t('q.obj.more', { n: left })}</button>}
      {g.anonymous > 0 && <p className="muted tiny">{t('q.obj.anon', { n: g.anonymous })}</p>}
      {err && <p className="qpre-err" role="alert">{err}</p>}
    </div>
  )
}

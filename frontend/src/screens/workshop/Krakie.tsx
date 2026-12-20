// Krakie, collègue virtuel de la séance (L58, D-L57-02, D-L57-03 ; maquette 1 et 1 bis) : sa ligne dans « Dans la salle »,
// son volume (silencieux, discret, actif), « Krakie, ton avis ? », ses remarques signées « sans IA », le tiroir des réglages
// (animateur en option, IA du projet). Il propose, le BA décide : rien de lui n'entre au mur ou au glossaire sans un clic.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useI18n } from '../../i18n'
import { Icon, Krakie } from '../../kit'
import { Avatar, useDialog } from './common'
import { wapi, type AiResponse, type AiRole, type KrakieFinding, type KrakieSettings, type KrakieVolume, type Note, type Session, type Tip, type WorkshopView } from './wapi'
import type { Act } from './Board'
import { useNow } from './live'
import { mateState, visibleBubbles, type KrakieBubble, type MateState } from './logic'

export const VOLUMES: KrakieVolume[] = ['silent', 'discreet', 'active']
const VOL_ICON: Record<KrakieVolume, string> = { silent: 'volume-xmark', discreet: 'volume-low', active: 'volume-high' }
const ROLE_ICON: Record<string, string> = { duplicates: 'equals', disagreements: 'not-equal', coverage: 'chart-simple', time: 'hourglass-half', signals: 'triangle-exclamation', facilitator: 'person-chalkboard' }
export const krakieOf = (s: Session): KrakieSettings => s.krakie ?? { volume: 'discreet', facilitator: false }
export const AI_ROLES: AiRole[] = ['definitions', 'what_if', 'notes', 'summary_draft']
const AI_ICON: Record<AiRole, string> = { definitions: 'book', what_if: 'circle-question', notes: 'note-sticky', summary_draft: 'file-lines' }
const TIP_POLL_MS = 60_000

/** Astuce de l'animateur (L58, CONTRACTS §22.2) : proposée par Krakie au poste du scribe seulement, si l'option animateur
 *  est allumée et le volume n'est pas silencieux. Déclencheurs déterministes côté serveur ; une astuce à la fois. */
export function TipBanner({ pid, session, scribe }: { pid: string; session: Session; scribe: boolean }) {
  const { t } = useI18n()
  const k = krakieOf(session)
  const active = scribe && k.facilitator && k.volume !== 'silent'
  const [tip, setTip] = useState<Tip | null>(null)
  useEffect(() => {
    if (!active) { setTip(null); return }
    let stop = false
    const poll = async () => {
      try { const r = await wapi.tips(pid, session.id); if (!stop && r.tip) setTip(r.tip) } catch { /* débit, main perdue : on réessaie au prochain tour */ }
    }
    void poll()
    const h = setInterval(() => void poll(), TIP_POLL_MS)
    return () => { stop = true; clearInterval(h) }
  }, [active, pid, session.id, session.phase])
  if (!tip || !active) return null
  const dismiss = async () => { setTip(null); try { await wapi.dismissTip(pid, session.id, tip.id) } catch { /* déjà écartée */ } }
  return (
    <section className="kk-tip" role="status" aria-live="polite" aria-labelledby="kk-tip-h" data-testid="kk-tip" data-tip={tip.id}>
      <Krakie pose="reflechit" size={36} float={false} animated={false} presence="guide" />
      <div className="grow">
        <div className="hd"><b id="kk-tip-h">{t('kk.tipH')}</b><span className="kb calc"><Icon name="calculator" />{t('kk.noAi')}</span><span className="ttl">{tip.title}</span></div>
        <p className="ask">{tip.ask}</p>
        {tip.because && <small className="muted">{t('kk.tipWhy', { why: tip.because })}</small>}
      </div>
      <div className="acts">
        <button type="button" className="btn sm" onClick={() => void dismiss()} data-testid="kk-tip-done"><Icon name="check" />{t('kk.tipDone')}</button>
        <button type="button" className="btn sm ghost" onClick={() => setTip(null)} data-testid="kk-tip-later">{t('kk.tipLater')}</button>
      </div>
    </section>
  )
}

/** Rôles de Krakie avec IA (L58, CONTRACTS §22.2), seulement si l'IA est activée pour le projet : à la demande du BA ;
 *  les propositions arrivent au bac « en attente », signées « Krakie (IA) ». */
function AiRoles({ pid, view, session, scribe, act }: { pid: string; view: WorkshopView; session: Session; scribe: boolean; act: Act }) {
  const { t } = useI18n()
  const [busy, setBusy] = useState<AiRole | null>(null)
  const [last, setLast] = useState<AiResponse | null>(null)
  const roles = (view.framework?.ai_roles?.map(r => r.id) ?? AI_ROLES).filter(r => AI_ROLES.includes(r))
  const run = async (role: AiRole) => {
    setBusy(role)
    await act(async () => { setLast(await wapi.krakieAi(pid, session.id, role)) })
    setBusy(null)
  }
  const sent = last ? Object.entries(last.sent).filter(([, n]) => n > 0).map(([k, n]) => t('kk.sent.' + k, { n })).join(', ') : ''
  return (
    <div className="kk-ai" data-testid="kk-ai">
      <h3><span className="kb ia"><Icon name="wand-magic-sparkles" />{t('kk.withAi')}</span>{t('kk.aiAsk')}</h3>
      <div className="kk-ai-btns">
        {roles.map(r => <button key={r} type="button" className="btn sm" disabled={!scribe || !!busy} aria-busy={busy === r} onClick={() => void run(r)} data-testid={'kk-ai-' + r}>
          <Icon name={busy === r ? 'spinner' : AI_ICON[r]} />{t('kk.ai.' + r)}</button>)}
      </div>
      {last && <p className="kk-ai-out" role="status" data-testid="kk-ai-out">
        {t('kk.aiProposed', { n: last.proposed.length })}{last.ignored ? ' ' + t('kk.aiIgnored', { n: last.ignored }) : ''}
        <small className="muted">{t('kk.aiSent', { provider: [last.provider?.name, last.provider?.model].filter(Boolean).join(' · ') || '?', what: sent || t('kk.sent.nothing') })}</small></p>}
      <small className="muted">{t('kk.aiPrivacy')}</small>
    </div>
  )
}

/** « Dans la salle » : participants (prénom et rôle), leurs post-it au mur, et Krakie qui ne vote pas. */
export function Room({ session, notes }: { session: Session; notes: Note[] }) {
  const { t } = useI18n()
  const k = krakieOf(session)
  const count = (name: string) => notes.filter(n => n.author.kind === 'human' && n.author.name.trim().toLowerCase() === name.trim().toLowerCase()).length
  const kk = notes.filter(n => n.author.kind === 'krakie').length
  return (
    <section className="card" aria-labelledby="kk-room-h" data-testid="kk-room">
      <div className="hd"><h2 id="kk-room-h">{t('kk.room')}</h2><span className="ws-count">{session.participants.length} + 1</span><span className="grow" /><span className="muted" style={{ fontSize: 12 }}>{t('kk.roomSub')}</span></div>
      <ul className="kk-people">
        {session.participants.map(p => <li key={p.id}><Avatar who={p} /><span className="nm"><b>{p.first_name}</b> <small>{p.role}</small></span><span className="pc">{t('kk.nNotes', { n: count(p.first_name) })}</span></li>)}
        <li className="kkrow" data-testid="kk-row"><Avatar who={{ kind: 'krakie' }} presence="decor" /><span className="nm"><b>{t('ws.krakie')}</b> <small>{t('ws.krakieRole')}</small></span>
          <span className="vol-tag">{t('kk.vol.' + k.volume)}</span><span className="pc">{kk ? t('kk.nNotes', { n: kk }) : t('kk.noVote')}</span></li>
      </ul>
      {session.participants.length > 6 && <div className="notice warn kk-crowd" role="status"><Icon name="users" />{t('kk.crowd', { n: session.participants.length })}</div>}
    </section>
  )
}

/** Panneau de Krakie sur le poste du BA : volume, « ton avis ? », remarques (le BA tranche), accès aux réglages. */
export function KrakiePanel({ pid, view, session, scribe, act }: { pid: string; view: WorkshopView; session: Session; scribe: boolean; act: Act }) {
  const { t } = useI18n()
  const k = krakieOf(session)
  const [open, setOpen] = useState(false)
  const closeDrawer = useCallback(() => setOpen(false), [])
  const [findings, setFindings] = useState<KrakieFinding[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [gone, setGone] = useState<Set<number>>(() => new Set())
  const setVol = (v: KrakieVolume) => act(() => wapi.updateSession(pid, session.id, { krakie: { volume: v } }))
  const ask = async () => {
    setBusy(true)
    let out: KrakieFinding[] = []
    const ok = await act(async () => { const r = await wapi.krakieOpinion(pid, session.id, k.volume !== 'silent'); out = r.findings })
    if (ok) { setFindings(out); setGone(new Set()) }
    setBusy(false)
  }
  const shown = (findings ?? []).map((f, i) => ({ f, i })).filter(x => !gone.has(x.i))
  return (
    <>
      <section className="card kk-panel" aria-labelledby="kk-h" data-testid="kk-panel">
        <div className="kk-top"><Krakie pose="reflechit" size={30} float={false} animated={false} presence="dialog" /><h2 id="kk-h">{t('ws.krakie')}</h2><small className="muted">{t('ws.krakieRole')}</small><span className="grow" />
          <button type="button" className="btn sm ghost" onClick={() => setOpen(true)} data-testid="kk-settings"><Icon name="gear" />{t('kk.settings')}</button></div>
        <div className="kk-ctl">
          <div className="kk-seg" role="radiogroup" aria-label={t('kk.volume')}>
            {VOLUMES.map(v => <button key={v} type="button" role="radio" aria-checked={k.volume === v} disabled={!scribe} onClick={() => { if (v !== k.volume) void setVol(v) }} data-testid={'kk-vol-' + v}><Icon name={VOL_ICON[v]} />{t('kk.vol.' + v)}</button>)}
          </div>
          <button type="button" className="btn sm kk-ask" disabled={!scribe || busy} onClick={() => void ask()} data-testid="kk-ask"><Icon name="comments" />{t('kk.ask')}</button>
        </div>
        <p className="kk-vdesc">{t('kk.volDesc.' + k.volume)}</p>
        {!!view.settings?.ai_enabled && <AiRoles pid={pid} view={view} session={session} scribe={scribe} act={act} />}
        {findings !== null && <ul className="kk-findings" aria-live="polite" data-testid="kk-findings">
          {shown.map(({ f, i }) => (
            <li key={i} className="kk-f">
              <div className="who"><Avatar who={{ kind: 'krakie' }} size={20} /><b>{t('ws.krakie')}</b><span className="kb calc"><Icon name="calculator" />{t('kk.noAi')}</span>
                <span className="k"><Icon name={ROLE_ICON[f.role] ?? 'lightbulb'} /> {t('kk.role.' + f.role)}</span></div>
              <p>{f.message}</p>
              {f.note && <small className="muted">{t('kk.postedToTray')}</small>}
              <div className="acts"><button type="button" className="btn sm" onClick={() => setGone(s => new Set(s).add(i))}><Icon name="check" />{t('kk.understood')}</button>
                <button type="button" className="btn sm ghost" onClick={() => setGone(s => new Set(s).add(i))}><Icon name="xmark" />{t('kk.ignore')}</button></div>
            </li>))}
          {!shown.length && <li className="muted kk-none">{findings.length ? t('kk.allSeen') : t('kk.nothing')}</li>}
        </ul>}
      </section>
      {open && <KrakieDrawer pid={pid} view={view} session={session} scribe={scribe} act={act} close={closeDrawer} />}
    </>
  )
}

/** Tiroir des réglages de Krakie pour la séance (maquette 1 bis). */
function KrakieDrawer({ pid, view, session, scribe, act, close }: { pid: string; view: WorkshopView; session: Session; scribe: boolean; act: Act; close: () => void }) {
  const { t } = useI18n()
  const k = krakieOf(session)
  const ai = !!view.settings?.ai_enabled
  // L60 (D-L60-04) : seul le propriétaire du projet règle l'IA ; sans l'information (serveur antérieur), la main du scribe
  const canAi = view.settings_rights ? view.settings_rights.ai : scribe
  const ref = useRef<HTMLDivElement>(null)
  useDialog(ref, close)
  const dots = session.dots_per_person ?? 3
  const [dotsTxt, setDotsTxt] = useState(String(dots)), [dotsBase, setDotsBase] = useState(dots)
  if (dots !== dotsBase) { setDotsBase(dots); setDotsTxt(String(dots)) }   // valeur changée par le serveur
  const commitDots = () => {   // à la sortie du champ ou à Entrée ; un champ vide n'envoie rien (≠ 0)
    const n = Number(dotsTxt)
    if (dotsTxt.trim() === '' || !Number.isInteger(n) || n < 0 || n > 20) { setDotsTxt(String(dots)); return }
    if (n !== dots) void act(() => wapi.updateSession(pid, session.id, { dots_per_person: n }))
  }
  return (
    <>
      <div className="kk-backdrop" onClick={close} />
      <div className="kk-drawer" role="dialog" aria-modal="true" aria-labelledby="kk-d-h" ref={ref} data-testid="kk-drawer">
        <div className="dh"><Krakie pose="accueil" size={36} float={false} animated={false} presence="modal" /><div className="grow"><h2 id="kk-d-h">{t('kk.drawerTitle')}</h2><small className="muted">{t('kk.drawerSub')}</small></div>
          <button type="button" className="btn ghost iconly" aria-label={t('common.close')} onClick={close}><Icon name="xmark" /></button></div>
        <div className="db">
          <div>
            <h3><Icon name="volume-low" />{t('kk.volume')}</h3>
            <div className="kk-vopts">{VOLUMES.map(v => (
              <button key={v} type="button" className="kk-vopt" aria-pressed={k.volume === v} disabled={!scribe} onClick={() => void act(() => wapi.updateSession(pid, session.id, { krakie: { volume: v } }))} data-testid={'kk-dvol-' + v}>
                <Icon name={VOL_ICON[v]} /><b>{t('kk.vol.' + v)}</b><span>{t('kk.volDesc.' + v)}</span></button>))}</div>
            <h3><Icon name="person-chalkboard" />{t('kk.facilH')}</h3>
            <div className="kk-caps"><div className="kk-cap"><span><b>{t('kk.facil')}</b><small>{t('kk.facilSub')}</small></span>
              <button type="button" className="ws-tog" role="switch" aria-checked={k.facilitator} aria-label={t('kk.facil')} disabled={!scribe} data-testid="kk-facil"
                onClick={() => void act(() => wapi.updateSession(pid, session.id, { krakie: { facilitator: !k.facilitator } }))} /></div></div>
            <div className="kk-guard">
              <span><Icon name="hand" />{t('kk.guard1')}</span><span><Icon name="diagram-project" />{t('kk.guard2')}</span><span><Icon name="scale-balanced" />{t('kk.guard3')}</span>
            </div>
          </div>
          <div>
            <h3><span className="kb calc"><Icon name="calculator" />{t('kk.noAi')}</span>{t('kk.alwaysH')}</h3>
            <ul className="kk-roles">{(['duplicates', 'disagreements', 'coverage', 'time', 'signals'] as const).map(r => <li key={r}><Icon name={ROLE_ICON[r]} /><span><b>{t('kk.role.' + r)}</b><small>{t('kk.roleSub.' + r + (r === 'signals' && !session.lifecycle_enabled ? 'NoLc' : ''))}</small></span></li>)}</ul>
            <h3><span className="kb ia"><Icon name="wand-magic-sparkles" />{t('kk.withAi')}</span>{t('kk.aiH')}</h3>
            <div className="kk-caps"><div className="kk-cap"><span><b>{t('kk.aiToggle')}</b><small>{t('kk.aiSub')}</small></span>
              <button type="button" className="ws-tog" role="switch" aria-checked={ai} aria-label={t('kk.aiToggle')} disabled={!canAi} data-testid="ws-ai"
                aria-describedby={canAi ? undefined : 'kk-ai-owner'} onClick={() => void act(() => wapi.settings(pid, { ai_enabled: !ai }))} /></div></div>
            {!canAi && <p className="kk-owner" id="kk-ai-owner" role="note" data-testid="kk-ai-owner"><Icon name="user-shield" />{t('kk.aiOwnerOnly')}</p>}
            {ai ? <p className="notice soon" role="status"><Icon name="circle-info" />{t('kk.aiOnRequest')}</p>
              : <p className="muted kk-aioff" data-testid="kk-ai-off">{t('kk.aiOffDefault')}</p>}
            <h3><Icon name="circle" />{t('kk.dotsH')}</h3>
            <label className="kk-cap"><span><b>{t('kk.dotsPer')}</b><small>{t('kk.dotsSub')}</small></span>
              <input type="number" inputMode="numeric" min={0} max={20} value={dotsTxt} disabled={!scribe} style={{ width: 72 }} data-testid="kk-dots"
                onChange={e => setDotsTxt(e.target.value)} onBlur={commitDots} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commitDots() } }} /></label>
          </div>
        </div>
        <div className="df"><button type="button" className="btn" onClick={close}>{t('common.close')}</button></div>
      </div>
    </>
  )
}

/** Bulles de Krakie sur l'écran projeté (mode actif seulement : le serveur ne les diffuse pas sinon) ; jamais de prénom. */
export function KrakieStage({ bubbles }: { bubbles: { id: number; text: string }[] }) {
  const { t } = useI18n()
  if (!bubbles.length) return null
  return (
    <div className="kk-stage" aria-live="polite" data-testid="kk-stage">
      <div className="kkav"><Krakie pose="accueil" size={54} float={false} animated={false} presence="guide" /><span>{t('ws.krakie')}</span></div>
      <div className="bubbles">{bubbles.map((b, i) => <div key={b.id} className={'bubble' + (i < bubbles.length - 1 ? ' old' : ' in')}><small><Icon name="calculator" />{t('kk.noAi')}</small>{b.text}</div>)}</div>
    </div>
  )
}

const MATE_ICON: Record<MateState, string> = { silent: 'volume-xmark', discreet: 'volume-low', active: 'volume-high', paused: 'circle-pause', closed: 'lock' }
/** Krakie sur le mur du participant (L62, spécification L58) : avatar, état (volume, ou séance en pause / close), légende courte,
 *  bulles en mode actif seulement. Aucune proposition, aucune action du BA, aucun prénom. */
export function KrakieMate({ session, bubbles, ai }: { session: Session; bubbles: KrakieBubble[]; ai: boolean }) {
  const { t } = useI18n()
  const st = mateState(krakieOf(session).volume, session.status)
  const now = useNow(bubbles.length ? 5000 : 60_000)
  const shown = visibleBubbles(bubbles, st, now)
  return (
    <section className={'kk-mate st-' + st} aria-labelledby="kk-mate-h" data-testid="kk-mate" data-state={st}>
      <div className="kk-mate-row">
        <Krakie pose="accueil" size={28} float={false} animated={false} presence="guide" />
        <div className="grow">
          <b id="kk-mate-h">{t('kk.mate.title')}</b>
          <small className="muted">{t('kk.mate.desc.' + st)}</small>
        </div>
        <span className="kk-mate-st" data-testid="kk-mate-state"><Icon name={MATE_ICON[st]} />{t('kk.mate.st.' + st)}</span>
        {!ai && <span className="kb calc" title={t('kk.mate.noAiTitle')}><Icon name="calculator" />{t('kk.noAi')}</span>}
      </div>
      {/* région annoncée toujours présente (vide hors mode actif) : une bulle qui arrive est lue */}
      <ul className="kk-mate-bubbles" aria-live="polite" aria-label={t('kk.mate.bubbles')} data-testid="kk-mate-bubbles">
        {shown.map((b, i) => <li key={b.id} className={'bubble' + (i === shown.length - 1 ? ' in' : ' old')}>{b.text}</li>)}
      </ul>
    </section>
  )
}

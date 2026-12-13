// Participants de la séance (L58, framework Data Therapy) : prénom, rôle libre, rôle du framework (expert métier, responsable
// des données, néophyte, pont sémantique, animateur). Alerte douce servie par le serveur (`sessions[].participants_check`) :
// plus de 6 personnes, rôles manquants par rapport à la composition idéale ; jamais bloquante. Prénoms seulement.
import { useState, type FormEvent } from 'react'
import { useI18n } from '../../i18n'
import { Icon } from '../../kit'
import type { Act } from './Board'
import { bindId, isTmp, realIds, stableId } from './boardWrites'
import * as vp from './viewPatches'
import { wapi, type FrameworkRole, type Participant, type Session, type WorkshopView } from './wapi'

export const FRAMEWORK_ROLES: FrameworkRole[] = ['domain_expert', 'data_owner', 'neophyte', 'semantic_bridge', 'facilitator']

export function ParticipantsPanel({ pid, view, session, scribe, act }: { pid: string; view: WorkshopView; session: Session; scribe: boolean; act: Act }) {
  const { t } = useI18n()
  const roles = (view.framework?.participant_roles?.map(r => r.id) ?? FRAMEWORK_ROLES).filter(r => FRAMEWORK_ROLES.includes(r))
  const people = session.participants.filter(p => p.kind !== 'krakie')
  const chk = session.participants_check
  const [name, setName] = useState(''), [role, setRole] = useState(''), [fr, setFr] = useState<FrameworkRole | ''>('')
  /** L63 : la liste change à l'écran tout de suite ; les envois partent dans l'ordre, un nouveau venu garde son identifiant provisoire jusqu'à la réponse. */
  const send = (list0: Participant[]) => {
    const list = list0.map(p => (p.id ? p : { ...p, id: vp.newTmpId('p') }))
    return act(async () => {
      const r = await wapi.updateSession(pid, session.id, { participants: list.map(p => ({ id: realIds.get(p.id) ?? (isTmp(p.id) ? '' : p.id), first_name: p.first_name, role: p.role, framework_role: p.framework_role ?? null })) })
      const humans = r.participants.filter(x => x.kind !== 'krakie')
      list.forEach((p, i) => { if (isTmp(p.id) && humans[i]) bindId(p.id, humans[i].id) })
      return r
    }, undefined, { patch: vp.setParticipants(session.id, list), key: 'session:' + session.id + ':participants', last: false,
      reconcile: (r: Session) => vp.setSessionFields(session.id, { participants: r.participants, participants_check: r.participants_check }) })
  }
  const patch = (id: string, f: Partial<Participant>) => send(people.map(p => (p.id === id ? { ...p, ...f } : p)))
  const add = async (e: FormEvent) => {
    e.preventDefault(); if (!name.trim()) return
    const n0 = name, r0 = role, f0 = fr
    setName(''); setRole(''); setFr('')   // L63 : le formulaire se vide aussitôt (la personne est déjà dans la liste) ; la saisie revient si le serveur refuse
    if (!(await send([...people, { id: '', first_name: n0.trim(), role: r0.trim(), framework_role: f0 || null }]))) { setName(c => c || n0); setRole(c => c || r0); setFr(c => c || f0) }
  }
  const ideal = chk?.ideal ?? view.framework?.ideal_group ?? {}
  return (
    <section className="card pa-card" aria-labelledby="ws-pp-h" data-testid="ws-people">
      <div className="hd"><h2 id="ws-pp-h">{t('pa.title')}</h2><span className="ws-count">{people.length}</span><span className="grow" />
        <span className="muted" style={{ fontSize: 12 }}>{t('pa.privacy')}</span></div>
      {chk && (chk.over || chk.missing.length > 0) && <div className="notice soon pa-check" role="status" data-testid="ws-people-check">
        <Icon name="circle-info" />
        <span>
          {chk.over && <span className="pa-line" data-testid="ws-people-over">{t('pa.over', { n: chk.count, max: chk.max })}</span>}
          {chk.missing.length > 0 && <span className="pa-line">{t('pa.missing', { roles: chk.missing.map(r => t('pa.roleA.' + r)).join(', ') })}</span>}
          <span className="pa-line muted">{t('pa.soft')}</span>
        </span>
      </div>}
      <div className="pa-ideal" aria-label={t('pa.idealLabel')}>
        {roles.map(r => {
          const n = chk?.roles?.[r] ?? people.filter(p => p.framework_role === r).length, want = ideal[r] ?? 0
          return <span key={r} className={'pa-role' + (want && n >= want ? ' ok' : want ? ' todo' : '')}>{t('pa.role.' + r)} <b>{want ? `${n}/${want}` : n}</b></span>
        })}
      </div>
      <ul className="pa-list">
        {people.map(p => (
          <li key={stableId(p.id)} data-testid="ws-person" aria-busy={isTmp(p.id) || undefined}>
            <PersonName value={p.first_name} label={t('pa.firstName')} required disabled={!scribe} onSave={v => void patch(p.id, { first_name: v })} />
            <PersonName value={p.role} label={t('pa.roleFree')} disabled={!scribe} onSave={v => void patch(p.id, { role: v })} />
            <select value={p.framework_role ?? ''} disabled={!scribe} aria-label={t('pa.frameworkRoleOf', { name: p.first_name })} onChange={e => void patch(p.id, { framework_role: (e.target.value || null) as FrameworkRole | null })} data-testid="ws-person-role">
              <option value="">{t('pa.noRole')}</option>{roles.map(r => <option key={r} value={r}>{t('pa.role.' + r)}</option>)}</select>
            <button type="button" className="btn ghost sm iconly" disabled={!scribe} aria-label={t('pa.remove', { name: p.first_name })} title={t('pa.remove', { name: p.first_name })}
              onClick={() => void send(people.filter(x => x.id !== p.id))}><Icon name="xmark" /></button>
          </li>))}
        {!people.length && <li className="muted">{t('pa.empty')}</li>}
      </ul>
      <form className="pa-add" onSubmit={add}>
        <input type="text" value={name} onChange={e => setName(e.target.value)} placeholder={t('pa.firstName')} aria-label={t('pa.firstName')} maxLength={80} autoComplete="off" disabled={!scribe} data-testid="ws-person-name" />
        <input type="text" value={role} onChange={e => setRole(e.target.value)} placeholder={t('pa.roleFreePh')} aria-label={t('pa.roleFree')} maxLength={120} autoComplete="off" disabled={!scribe} />
        <select value={fr} onChange={e => setFr(e.target.value as FrameworkRole | '')} aria-label={t('pa.frameworkRole')} disabled={!scribe} data-testid="ws-person-new-role">
          <option value="">{t('pa.noRole')}</option>{roles.map(r => <option key={r} value={r}>{t('pa.role.' + r)}</option>)}</select>
        <button type="submit" className="btn sm" disabled={!scribe || !name.trim()} data-testid="ws-person-add"><Icon name="plus" />{t('pa.add')}</button>
      </form>
    </section>
  )
}

function PersonName({ value, label, onSave, disabled, placeholder, required }: { value: string; label: string; onSave: (v: string) => void; disabled?: boolean; placeholder?: string; required?: boolean }) {
  const [v, setV] = useState(value), [base, setBase] = useState(value)
  if (value !== base) { setBase(value); setV(value) }
  return <input type="text" value={v} aria-label={label} placeholder={placeholder} disabled={disabled} autoComplete="off" maxLength={120}
    onChange={e => setV(e.target.value)} onBlur={() => { const n = v.trim(); if (n === value) return; if (required && !n) { setV(value); return } onSave(n) }}
    onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
}

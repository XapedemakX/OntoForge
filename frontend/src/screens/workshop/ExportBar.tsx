// Export Word / PDF du compte rendu et des fiches de règle (L59) ; libellés dans i18n (clés « wex. », revue devfront M4). Google Docs : le .docx s'importe tel quel (Fichier > Ouvrir > Importer), aucune API Google.
import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../../i18n'
import { Icon } from '../../kit'
import { request } from '../../lib/http'

export type ExportFormat = 'word' | 'pdf' | 'gdocs'
type Tpl = { has_logo: boolean; use_logo: boolean; footer: string; language: 'auto' | 'fr' | 'en'; limits: { logo_bytes: number } }


const base = (pid: string) => `/api/projects/${encodeURIComponent(pid)}/workshop/exports`

async function fail(o: { message: string }): Promise<never> { throw new Error(o.message) }

export function ExportBar({ pid, sessionId, fmt, ownLogo }: { pid: string; sessionId: string; fmt: ExportFormat; ownLogo: boolean }) {
  const { t } = useI18n()
  const [logoV, setLogoV] = useState(0)   // l'aperçu du logo se recharge après « Remplacer le logo » (M4)
  const [tpl, setTpl] = useState<Tpl | null>(null)
  const [what, setWhat] = useState<'report' | 'rules'>('report')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const load = async () => { const o = await request(base(pid) + '/template'); if (o.ok) { setTpl(await o.res.json()); setLogoV(v => v + 1) } else setMsg(o.message) }
  useEffect(() => { void load() }, [pid])   // eslint-disable-line react-hooks/exhaustive-deps

  const put = async (body: Record<string, unknown>) => {
    const o = await request(base(pid) + '/template', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (!o.ok) return setMsg(o.message)
    setTpl(await o.res.json()); setMsg(t('wex.saved'))
  }
  const upload = async (f: File) => {
    if (tpl && f.size > tpl.limits.logo_bytes) return setMsg(t('wex.big', { n: Math.round(tpl.limits.logo_bytes / 1024) }))
    const form = new FormData(); form.append('file', f)
    const o = await request(base(pid) + '/template/logo', { method: 'POST', body: form })
    if (!o.ok) return setMsg(o.message)
    setMsg(''); await load()
  }
  const drop = async () => { const o = await request(base(pid) + '/template/logo', { method: 'DELETE' }); if (!o.ok) setMsg(o.message); else await load() }

  const go = async () => {
    setBusy(true); setMsg('')
    try {
      // « Votre logo » choisi : le logo du projet est utilisé ; sinon le gabarit OntoForge sans logo
      if (tpl && tpl.use_logo !== ownLogo) await put({ use_logo: ownLogo })
      const ext = fmt === 'pdf' ? 'pdf' : 'docx'
      const url = what === 'report' ? `${base(pid)}/sessions/${encodeURIComponent(sessionId)}/report?format=${ext}&scope=project` : `${base(pid)}/rules?format=${ext}`
      const o = await request(url)
      if (!o.ok) return await fail(o)
      const blob = await o.res.blob()
      const name = /filename="([^"]+)"/.exec(o.res.headers.get('Content-Disposition') || '')?.[1] || `export.${ext}`
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(a.href), 4000)
    } catch (e) { setMsg((e as Error).message) } finally { setBusy(false) }
  }
  const label = fmt === 'pdf' ? 'PDF' : fmt === 'gdocs' ? 'Google Docs (.docx)' : 'Word'
  return (
    <div className="ws-exp" data-testid="ws-export-bar" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
      <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
        <label>{t('wex.what')}{' '}
          <select value={what} onChange={e => setWhat(e.target.value as 'report' | 'rules')} data-testid="ws-export-what">
            <option value="report">{t('wex.report')}</option><option value="rules">{t('wex.rules')}</option>
          </select></label>
        <label>{t('wex.lang')}{' '}
          <select value={tpl?.language ?? 'auto'} onChange={e => void put({ language: e.target.value })}>
            <option value="auto">{t('wex.auto')}</option><option value="fr">Français</option><option value="en">English</option>
          </select></label>
        <label>{t('wex.footer')}{' '}
          <input type="text" maxLength={160} defaultValue={tpl?.footer ?? ''} key={tpl?.footer ?? ''} onBlur={e => { if (e.target.value !== (tpl?.footer ?? '')) void put({ footer: e.target.value }) }} /></label>
      </div>
      {ownLogo && (
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <input ref={file} type="file" accept="image/png,image/jpeg,image/svg+xml" hidden data-testid="ws-logo-input"
            onChange={e => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = '' }} />
          {tpl?.has_logo && <img src={base(pid) + '/template/logo?v=' + logoV} alt="" height={28} />}
          <button className="btn" type="button" onClick={() => file.current?.click()}><Icon name="image" /> {tpl?.has_logo ? t('wex.replace') : t('wex.pick')}</button>
          {tpl?.has_logo ? <button className="btn" type="button" onClick={() => void drop()}>{t('wex.remove')}</button> : <small>{t('wex.noLogo')}</small>}
          <small>{t('wex.logoTitle')}</small>
        </div>
      )}
      <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
        <small className="grow" role="status"><Icon name="circle-info" /> {msg || (fmt === 'gdocs' ? t('wex.gdocs') : '')}</small>
        <button className="btn primary" type="button" disabled={busy} onClick={() => void go()} data-testid="ws-export"><Icon name="download" />{busy ? t('wex.busy') : t('wex.go', { f: label })}</button>
      </div>
    </div>
  )
}

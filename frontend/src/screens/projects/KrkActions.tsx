// L59 : archive de projet .krk (CONTRACTS §23). Export depuis la carte d'un projet, import depuis l'écran Projets.
// L'import crée toujours un NOUVEAU projet ; un refus du serveur (archive altérée, version future, trop grosse...) s'affiche tel quel.
import { useRef, useState } from 'react'
import { api, ApiError } from '../../api'
import { Button } from '../../kit'
import { useI18n } from '../../i18n'
import { ErrorView, useToast } from '../../ui'

export function KrkExportButton({ id }: { id: string }) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<unknown>(null)
  const run = async (e: { stopPropagation: () => void }) => {
    e.stopPropagation(); setBusy(true); setErr(null)
    try { await api.exportKrk(id) } catch (x) { setErr(x) } finally { setBusy(false) }
  }
  return <>
    <Button size="sm" variant="ghost" icon="file-zipper" disabled={busy} data-testid="krk-export" title={t('krk.export.hint')} onClick={run}>{t('krk.export')}</Button>
    {err !== null && <div onClick={e => e.stopPropagation()}><ErrorView error={err} what={t('krk.export.what')} /></div>}
  </>
}

export function KrkImport({ onDone }: { onDone: (id: string) => void }) {
  const { t } = useI18n()
  const toast = useToast()
  const input = useRef<HTMLInputElement>(null)
  const [workshop, setWorkshop] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<unknown>(null)
  const [retry, setRetry] = useState<File | null>(null)   // jeux locaux refusés par cette instance : réimport possible sans eux
  const go = async (file: File, localData = true) => {
    setBusy(true); setErr(null); setRetry(null)
    try {
      const r = await api.importKrk(file, { workshop, localData })
      if (r.warnings.length) toast(t('krk.import.warn', { n: r.warnings.length }))
      onDone(r.project.id)
    } catch (e) {
      setErr(e)
      if (e instanceof ApiError && e.code === 'krk_local_data') setRetry(file)
    } finally { setBusy(false) }
  }
  return (
    <div className="col" data-testid="krk-import">
      <div className="row">
        <Button icon="file-import" disabled={busy} data-testid="krk-import-btn" onClick={() => input.current?.click()}>{t('krk.import')}</Button>
        <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={workshop} onChange={e => setWorkshop(e.target.checked)} />{t('krk.import.workshop')}</label>
        <input ref={input} type="file" hidden accept=".krk,application/zip" aria-label={t('krk.import')}
          onChange={e => { const f = e.target.files?.[0]; if (f) void go(f); e.target.value = '' }} />
      </div>
      <span className="muted">{t('krk.import.hint')}</span>
      <ErrorView error={err} what={t('krk.import.what')} />
      {retry && <div className="row"><Button size="sm" disabled={busy} data-testid="krk-retry" onClick={() => void go(retry, false)}>{t('krk.import.noLocal')}</Button></div>}
    </div>
  )
}

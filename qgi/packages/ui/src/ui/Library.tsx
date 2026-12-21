/**
 * L84 : bibliothèque des requêtes enregistrées (adaptateur `QueryStore` : list, save, remove ; `config.library`). Relancer
 * exécute ici (arbre : SPARQL du cœur `toSparql` ; SPARQL : contrôle de lecture seule du cœur), Ouvrir passe la requête à la
 * recherche guidée ou à l'éditeur SPARQL. Enregistrer prend la requête courante (dernier `qgi-query-change`) et émet `qgi-save`.
 * Questions de compétence (`library.competency`) : aucun adaptateur au contrat, non affichées (journal/L84/rapport.md).
 */
import { useCallback, useEffect, useState } from 'react'
import { toSparql } from '@qgi/core'
import { detail } from '../events.js'
import { readLibrary, saveBody, MAX_NAME, type Saved } from '../library.js'
import { useQgi } from './context.js'
import { Icon } from './icons.js'
import { Results } from './Results.js'
import { useRun } from './useRun.js'

export function Library() {
  const { t, cfg, store, vocab, emit, uid, currentQuery, openQuery } = useQgi()
  const run = useRun()
  const [items, setItems] = useState<Saved[] | null>(null)
  const [skipped, setSkipped] = useState(0)
  const [error, setError] = useState(false)
  const [msg, setMsg] = useState('')
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  const [renaming, setRenaming] = useState<string | null>(null)
  const [rname, setRname] = useState('')
  const [confirm, setConfirm] = useState<string | null>(null)
  const [active, setActive] = useState<string | null>(null)
  const canList = !!store?.list
  const canWrite = cfg.library.editable && store?.writable !== false && !!store?.save
  const canRemove = cfg.library.editable && store?.writable !== false && !!store?.remove
  const announce = (m: string) => { setMsg(''); window.setTimeout(() => setMsg(m), 30) }

  const reload = useCallback(async () => {
    if (!store?.list) return
    try {
      const r = readLibrary(await store.list())
      setItems(r.items); setSkipped(r.skipped); setError(false)
    } catch { setError(true) }
  }, [store])
  useEffect(() => { void reload() }, [reload])
  if (!cfg.library.enabled || !store || !canList) return null

  const relaunch = (q: Saved) => {
    setActive(q.id)
    if (q.tree) {
      let s: string
      try { s = toSparql(q.tree, vocab) } catch { announce(t('qgi.lib.invalid')); return }
      void run.run(s, false)
    } else if (q.sparql) void run.run(q.sparql, false)
  }
  const save = async () => {
    const cur = currentQuery()
    const n = name.trim()
    if (!cur || !n || !store.save) return
    const body = saveBody(n, { tree: cur.tree ?? null, sparql: cur.tree ? null : cur.sparql ?? null })
    try {
      const r = await store.save(body)
      const id = r && typeof r === 'object' && typeof (r as { id?: unknown }).id === 'string' ? (r as { id: string }).id : null
      emit('qgi-save', detail.save(id, body.name, body.tree as object | null, body.sparql))
      setNaming(false); setName(''); announce(t('qgi.lib.saved', { n: body.name })); await reload()
    } catch { announce(t('qgi.lib.error')) }
  }
  const rename = async (q: Saved) => {
    const n = rname.trim()
    if (!n || !store.save) return
    try {
      await store.save({ ...saveBody(n, { tree: q.tree, sparql: q.sparql }, q.id), description: q.description })
      setRenaming(null); announce(t('qgi.lib.renamed', { n })); await reload()
    } catch { announce(t('qgi.lib.error')) }
  }
  const remove = async (q: Saved) => {
    if (!store.remove) return
    try { await store.remove(q.id); setConfirm(null); announce(t('qgi.lib.deleted', { n: q.name })); await reload() } catch { announce(t('qgi.lib.error')) }
  }
  const open = (q: Saved) => {
    const ok = q.tree ? openQuery({ tree: q.tree }) : q.sparql ? openQuery({ sparql: q.sparql }) : false
    announce(ok ? t('qgi.lib.opened', { n: q.name }) : t('qgi.lib.cantOpen'))
  }
  const nameId = `${uid}-lib-name`
  return (
    <details className="qgi-fold qgi-library" data-testid="qgi-library">
      <summary><Icon name="chevronRight" /><Icon name="book" /><span>{t('qgi.lib.title')}</span>
        {items && <span className="qgi-muted qgi-small">{t('qgi.lib.count', { n: items.length })}</span>}</summary>
      <div className="qgi-fold-body">
        <div className="qgi-sr" role="status" aria-live="polite">{msg}</div>
        {canWrite && !naming && <button type="button" className="qgi-btn" onClick={() => setNaming(true)} data-testid="qgi-lib-save"><Icon name="save" /><span>{t('qgi.lib.save')}</span></button>}
        {canWrite && naming && (
          <form className="qgi-lib-form" onSubmit={(e) => { e.preventDefault(); void save() }}>
            <label htmlFor={nameId}>{t('qgi.lib.name')}</label>
            <input id={nameId} type="text" value={name} maxLength={MAX_NAME} onChange={(e) => setName(e.target.value)} data-testid="qgi-lib-name"
              onKeyDown={(e) => { if (e.key === 'Escape') setNaming(false) }} />
            <button type="submit" className="qgi-btn qgi-primary" disabled={!name.trim() || !currentQuery()} data-testid="qgi-lib-save-go"><Icon name="check" /><span>{t('qgi.lib.saveGo')}</span></button>
            <button type="button" className="qgi-btn qgi-ghost" onClick={() => setNaming(false)}><Icon name="close" /><span>{t('qgi.cancel')}</span></button>
            {!currentQuery() && <span className="qgi-muted qgi-small">{t('qgi.lib.nothing')}</span>}
          </form>
        )}
        {!canWrite && <p className="qgi-muted qgi-small">{t('qgi.lib.readonly')}</p>}
        {error && <p className="qgi-notice qgi-error" role="alert"><Icon name="alert" /> <span>{t('qgi.lib.error')}</span></p>}
        {skipped > 0 && <p className="qgi-notice qgi-warn" role="status"><Icon name="alert" /> <span>{t('qgi.lib.skipped', { n: skipped })}</span></p>}
        {items && items.length === 0 && <p className="qgi-muted">{t('qgi.lib.none')}</p>}
        {items && items.length > 0 && (
          <ul className="qgi-lib-list" aria-label={t('qgi.lib.title')} data-testid="qgi-lib-list">
            {items.map((q) => (
              <li key={q.id} className={active === q.id ? 'qgi-on' : undefined} data-testid="qgi-lib-item">
                {renaming === q.id ? (
                  <form className="qgi-lib-form" onSubmit={(e) => { e.preventDefault(); void rename(q) }}>
                    <input type="text" value={rname} maxLength={MAX_NAME} aria-label={t('qgi.lib.rename')} onChange={(e) => setRname(e.target.value)} />
                    <button type="submit" className="qgi-btn qgi-primary" disabled={!rname.trim()}><Icon name="check" /><span>{t('qgi.lib.renameGo')}</span></button>
                    <button type="button" className="qgi-btn qgi-ghost" onClick={() => setRenaming(null)}><Icon name="close" /><span>{t('qgi.cancel')}</span></button>
                  </form>
                ) : confirm === q.id ? (
                  <div className="qgi-lib-form" role="group" aria-label={t('qgi.lib.confirm', { n: q.name })}>
                    <span>{t('qgi.lib.confirm', { n: q.name })}</span>
                    <button type="button" className="qgi-btn qgi-danger" onClick={() => void remove(q)} data-testid="qgi-lib-delete-go"><Icon name="trash" /><span>{t('qgi.lib.delete')}</span></button>
                    <button type="button" className="qgi-btn qgi-ghost" onClick={() => setConfirm(null)}><Icon name="close" /><span>{t('qgi.cancel')}</span></button>
                  </div>
                ) : (
                  <>
                    <button type="button" className="qgi-item qgi-lib-main" onClick={() => relaunch(q)} title={t('qgi.lib.run')} data-testid="qgi-lib-run">
                      <Icon name="play" /><span className="qgi-item-l">{q.name}</span>
                      <span className="qgi-muted qgi-small">{t(q.tree ? 'qgi.lib.kind.guided' : 'qgi.lib.kind.sparql')}{q.updated ? ' · ' + q.updated : ''}</span></button>
                    <span className="qgi-tools">
                      <button type="button" className="qgi-icon-btn" aria-label={t('qgi.lib.open') + ' : ' + q.name} title={t('qgi.lib.open')} onClick={() => open(q)} data-testid="qgi-lib-open"><Icon name="pen" /></button>
                      {canWrite && <button type="button" className="qgi-icon-btn" aria-label={t('qgi.lib.rename') + ' : ' + q.name} title={t('qgi.lib.rename')} onClick={() => { setRenaming(q.id); setRname(q.name) }} data-testid="qgi-lib-rename"><Icon name="tag" /></button>}
                      {canRemove && <button type="button" className="qgi-icon-btn" aria-label={t('qgi.lib.delete') + ' : ' + q.name} title={t('qgi.lib.delete')} onClick={() => setConfirm(q.id)} data-testid="qgi-lib-delete"><Icon name="trash" /></button>}
                    </span>
                    {q.description && <p className="qgi-muted qgi-small qgi-lib-desc">{q.description}</p>}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        {active && <Results state={run} />}
      </div>
    </details>
  )
}

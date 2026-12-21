/**
 * L84 : sorties de l'hôte (config.host_outputs, adaptateur `translator`) en onglets : le composant ne traduit pas, il demande à
 * l'hôte et affiche sa réponse en texte (bornée par `safeOutput`). Appels seulement quand le pli est ouvert, après une pause de
 * `limits.translate_debounce_ms`, annulés au changement de requête.
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { HostOutput } from '../adapters.js'
import { safeOutput, shownOutputs } from '../hostout.js'
import { toRunError } from '../run.js'
import { useQgi } from './context.js'
import { Icon } from './icons.js'

type Slot = { busy: true } | { busy: false; out: HostOutput } | { busy: false; error: string }

export function HostOutputs({ tree, sparql }: { tree: unknown; sparql: string | null }) {
  const { t, cfg, translator, uiLang, uid } = useQgi()
  const outs = useMemo(() => shownOutputs(cfg.host_outputs, translator, uiLang), [cfg.host_outputs, translator, uiLang])
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState(0)
  const [slots, setSlots] = useState<Record<string, Slot>>({})
  const [copied, setCopied] = useState(false)
  const current = outs[Math.min(tab, outs.length - 1)]
  const asked = useRef(new Set<string>())
  useEffect(() => { asked.current.clear(); setSlots({}) }, [sparql, tree])
  useEffect(() => {
    if (!open || !translator || !sparql || !current || asked.current.has(current.id)) return
    const c = new AbortController()
    const id = current.id
    let done = false
    const finish = (slot: Slot) => { done = true; if (!c.signal.aborted) setSlots((s) => ({ ...s, [id]: slot })) }
    const h = window.setTimeout(() => {
      asked.current.add(id)
      setSlots((s) => ({ ...s, [id]: { busy: true } }))
      Promise.resolve().then(() => translator.translate({ tree: tree ?? null, sparql }, { output: id, signal: c.signal }))
        .then((r) => finish({ busy: false, out: safeOutput(r, id) }))
        .catch((e) => {
          const err = toRunError(e)
          if (err) finish({ busy: false, error: t('qgi.err.' + err.code) })
        })
    }, cfg.limits.translate_debounce_ms)
    return () => {
      window.clearTimeout(h)
      if (!done) { c.abort(); asked.current.delete(id); setSlots((s) => { const n = { ...s }; delete n[id]; return n }) }
    }
  }, [open, current?.id, sparql, tree]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!outs.length || !sparql) return null
  const slot = current ? slots[current.id] : undefined
  const keys = (e: KeyboardEvent<HTMLButtonElement>) => {
    const j = e.key === 'ArrowRight' ? (tab + 1) % outs.length : e.key === 'ArrowLeft' ? (tab - 1 + outs.length) % outs.length : e.key === 'Home' ? 0 : e.key === 'End' ? outs.length - 1 : -1
    if (j < 0) return
    e.preventDefault()
    setTab(j)
    const list = e.currentTarget.parentElement
    window.requestAnimationFrame(() => list?.querySelectorAll<HTMLButtonElement>('[role=tab]')[j]?.focus())
  }
  const text = slot && !slot.busy && 'out' in slot ? slot.out.text : null
  const copy = () => { if (text) void navigator.clipboard?.writeText(text).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1500) }, () => {}) }
  const panel = `${uid}-host-panel`
  return (
    <details className="qgi-fold" data-testid="qgi-host-out" onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary><Icon name="chevronRight" /><Icon name="code" /><span>{t('qgi.host.title')}</span><span className="qgi-muted qgi-small">{outs.map((o) => o.label).join(' · ')}</span></summary>
      <div className="qgi-fold-body">
        <div className="qgi-tabs qgi-subtabs" role="tablist" aria-label={t('qgi.host.title')}>
          {outs.map((o, i) => (
            <button key={o.id} type="button" role="tab" className="qgi-tab" id={`${uid}-host-${o.id}`} aria-selected={i === tab} aria-controls={panel} tabIndex={i === tab ? 0 : -1}
              data-testid={`qgi-host-tab-${o.id}`} onClick={() => setTab(i)} onKeyDown={keys}><span>{o.label}</span></button>
          ))}
        </div>
        <div id={panel} role="tabpanel" aria-labelledby={current ? `${uid}-host-${current.id}` : undefined} aria-busy={!!slot?.busy} className="qgi-host-panel" data-testid="qgi-host-panel">
          {(!slot || slot.busy) && <p className="qgi-muted" role="status">{t('qgi.host.busy')}</p>}
          {slot && !slot.busy && 'error' in slot && <p className="qgi-notice qgi-error" role="alert"><Icon name="alert" /> <span>{slot.error}</span></p>}
          {slot && !slot.busy && 'out' in slot && (
            <>
              <div className="qgi-out-tools">
                <span className={'qgi-badge' + (slot.out.lossy ? ' qgi-warn' : '')} data-testid="qgi-host-lossy">{t(slot.out.supported ? (slot.out.lossy ? 'qgi.host.lossy' : 'qgi.host.exact') : 'qgi.host.unsupported')}</span>
                {text && <button type="button" className="qgi-btn" onClick={copy}><Icon name={copied ? 'check' : 'copy'} /><span>{copied ? t('qgi.copied') : t('qgi.copy')}</span></button>}
              </div>
              {text ? <pre className="qgi-code" tabIndex={0} aria-label={current?.label} data-syntax={current?.syntax} data-testid="qgi-host-text">{text}</pre>
                : <p className="qgi-muted">{t('qgi.host.none')}</p>}
              {slot.out.notes.length > 0 && <ul className="qgi-notes" aria-label={t('qgi.host.notes')}>{slot.out.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
            </>
          )}
        </div>
      </div>
    </details>
  )
}

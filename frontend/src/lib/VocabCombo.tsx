// L65 : combobox ARIA (motif « liste à compléter ») posé sur un champ ou une zone de texte existants.
import { useCallback, useEffect, useId, useMemo, useState, type KeyboardEvent, type RefObject } from 'react'
import { useT } from '../i18n'
import { applySuggestion, currentWord, moveActive, rank, vocabContext, type Suggestion, type VocabItem } from './vocabComplete'
import './vocabCombo.css'

const ICON: Record<string, string> = { class: 'fa-cube', relation: 'fa-arrow-right-long', attribute: 'fa-tag', value: 'fa-circle-dot', term: 'fa-book' }

/**
 * Branche l'autocomplétion sur `ref` (input ou textarea). Flèches : parcourir ; Entrée ou Tab : insérer l'option active ;
 * Échap : fermer. Sans option active, Entrée et Tab gardent leur rôle habituel (envoyer, passer au champ suivant).
 */
export function useVocabCombo({ items, value, setValue, ref, enabled = true, max = 8 }:
  { items: VocabItem[]; value: string; setValue: (v: string) => void; ref: RefObject<HTMLInputElement | HTMLTextAreaElement | null>; enabled?: boolean; max?: number }) {
  const id = useId().replace(/:/g, '')
  const [caret, setCaret] = useState(0)
  const [active, setActive] = useState(-1)
  const [closed, setClosed] = useState(false)
  const cur = currentWord(value, caret), word = cur.word, before = value.slice(0, cur.start)
  const list: Suggestion[] = useMemo(() => (enabled && !closed ? rank(items, word, max, 1, vocabContext(items, before)) : []), [items, word, before, enabled, closed, max])
  const open = list.length > 0
  useEffect(() => setActive(-1), [word])

  const sync = useCallback(() => { const el = ref.current; if (el) setCaret(el.selectionStart ?? el.value.length) }, [ref])
  const pick = useCallback((s: Suggestion) => {
    const el = ref.current
    const r = applySuggestion(value, el?.selectionStart ?? caret, s.item.label)
    setValue(r.text); setCaret(r.caret); setActive(-1)
    requestAnimationFrame(() => { const e = ref.current; if (e) { e.focus(); e.setSelectionRange(r.caret, r.caret) } })
  }, [ref, value, caret, setValue])

  /** À appeler en tête du onKeyDown du champ ; renvoie vrai si la touche a été consommée. */
  const onKeyDown = useCallback((e: KeyboardEvent): boolean => {
    if (!open) return false
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setActive(a => moveActive(a, list.length, e.key)); return true }
    if ((e.key === 'Enter' || e.key === 'Tab') && active >= 0 && !e.shiftKey) { e.preventDefault(); pick(list[active]); return true }
    if (e.key === 'Enter') setClosed(true)   // la phrase part telle quelle : la liste ne cache pas les résultats
    if (e.key === 'Escape') { e.preventDefault(); setClosed(true); return true }
    return false
  }, [open, list, active, pick])

  const onChange = useCallback((v: string, pos: number | null) => { setValue(v); setCaret(pos ?? v.length); setClosed(false) }, [setValue])

  const inputProps = {
    role: 'combobox' as const, 'aria-autocomplete': 'list' as const, 'aria-expanded': open, 'aria-controls': `vc-${id}`,
    'aria-activedescendant': open && active >= 0 ? `vc-${id}-${active}` : undefined,
    onSelect: sync, onClick: sync, onBlur: () => setTimeout(() => setClosed(true), 120), onFocus: () => setClosed(false),
  }
  return { id, list, open, active, setActive, pick, onKeyDown, onChange, inputProps }
}

export function VocabList({ combo, above = false }: { combo: ReturnType<typeof useVocabCombo>; above?: boolean }) {
  const t = useT()
  const { id, list, open, active, pick, setActive } = combo
  return (
    <>
      <ul id={`vc-${id}`} role="listbox" aria-label={t('vc.list')} className={'vc-list' + (above ? ' above' : '')} hidden={!open}>
        {list.map((s, i) => (
          <li key={s.item.kind + (s.item.iri ?? s.item.value ?? s.item.label)} id={`vc-${id}-${i}`} role="option" aria-selected={i === active}
            className={'vc-opt ' + s.item.kind} onMouseDown={e => { e.preventDefault(); pick(s) }} onMouseEnter={() => setActive(i)}>
            <i className={'fa-solid ' + (ICON[s.item.kind] ?? 'fa-circle')} aria-hidden="true" />
            <span className="vc-label">{s.item.label}</span>
            {s.match !== s.item.label && <span className="vc-match">{s.match}</span>}
            <span className="vc-kind">{t('vc.kind.' + s.item.kind)}</span>
          </li>))}
      </ul>
      <span className="sr" role="status" aria-live="polite">{open ? t('vc.count', { n: list.length }) : ''}</span>
    </>
  )
}

/**
 * Combobox ARIA (motif « liste à compléter ») posée sur le champ de la barre libre. Suggestions, mot en cours et insertion
 * viennent du cœur (`suggest`, `currentWord`, `applySuggestion`). Flèches : parcourir ; Entrée ou Tab : insérer l'option active ;
 * Échap : fermer. Sans option active, Entrée garde son rôle (lancer la requête) et Tab passe au champ suivant.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type KeyboardEvent, type RefObject } from 'react'
import { applySuggestion, currentWord, fold, suggest, vocabContext, type Suggestion, type VocabItem } from '@qgi/core'
import { useQgi } from './context.js'
import { Icon } from './icons.js'

const KIND_ICON: Record<string, string> = { class: 'square', relation: 'arrowRight', attribute: 'tag', value: 'dot', term: 'list' }

export function useCombo({ items, value, setValue, inputRef, max = 8 }: {
  items: readonly VocabItem[]; value: string; setValue: (v: string) => void; inputRef: RefObject<HTMLInputElement>; max?: number
}) {
  const { uid } = useQgi()
  const [caret, setCaret] = useState(0)
  const [active, setActive] = useState(-1)
  const [closed, setClosed] = useState(true)
  const cur = currentWord(value, caret)
  const word = cur.word
  const before = value.slice(0, cur.start)
  // une seule suggestion identique au mot déjà tapé n'apporte rien : la liste reste fermée
  const list: Suggestion[] = useMemo(() => {
    if (closed || !word) return []
    const s = suggest(items, word, { max, context: vocabContext(items, before) })
    return s.length === 1 && fold(s[0].item.label) === fold(word) ? [] : s
  }, [items, word, before, closed, max])
  const open = list.length > 0
  useEffect(() => setActive(-1), [word])
  const listId = `${uid}-sugg`

  const sync = useCallback(() => { const el = inputRef.current; if (el) setCaret(el.selectionStart ?? el.value.length) }, [inputRef])
  const pick = useCallback((s: Suggestion) => {
    const el = inputRef.current
    const r = applySuggestion(value, el?.selectionStart ?? caret, s.item.label)
    setValue(r.text)
    setCaret(r.caret)
    setActive(-1)
    requestAnimationFrame(() => { const e = inputRef.current; if (e) { e.focus(); e.setSelectionRange(r.caret, r.caret) } })
  }, [inputRef, value, caret, setValue])

  /** À appeler en tête du onKeyDown du champ ; vrai si la touche a été consommée. */
  const onKeyDown = useCallback((e: KeyboardEvent): boolean => {
    if (!open) return false
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const n = list.length
      setActive((a) => (e.key === 'ArrowDown' ? (a + 1) % n : a <= 0 ? n - 1 : a - 1))
      return true
    }
    if ((e.key === 'Enter' || e.key === 'Tab') && active >= 0 && !e.shiftKey) { e.preventDefault(); pick(list[active]); return true }
    if (e.key === 'Escape') { e.preventDefault(); setClosed(true); return true }
    return false
  }, [open, list, active, pick])

  const onChange = useCallback((v: string, pos: number | null) => { setValue(v); setCaret(pos ?? v.length); setClosed(false) }, [setValue])

  const inputProps = {
    role: 'combobox' as const, 'aria-autocomplete': 'list' as const, 'aria-expanded': open, 'aria-controls': listId,
    'aria-activedescendant': open && active >= 0 ? `${listId}-${active}` : undefined,
    onSelect: sync, onClick: sync, onBlur: () => window.setTimeout(() => setClosed(true), 150),
  }
  return { listId, list, open, active, setActive, pick, onKeyDown, onChange, inputProps, inputRef }
}

/** I1 (revue mobile) : la liste s'ouvre au-dessus du champ quand la zone visible (`visualViewport`, clavier virtuel déduit) manque
 * de place dessous et en a plus dessus. */
function placeAbove(input: HTMLElement | null): boolean {
  if (!input) return false
  const vv = globalThis.visualViewport
  const top = vv ? vv.offsetTop : 0
  const height = vv ? vv.height : window.innerHeight
  const r = input.getBoundingClientRect()
  const below = top + height - r.bottom
  const above = r.top - top
  return below < 200 && above > below
}

export function ComboList({ combo }: { combo: ReturnType<typeof useCombo> }) {
  const { t } = useQgi()
  const { listId, list, open, active, pick, setActive, inputRef } = combo
  const [up, setUp] = useState(false)
  useLayoutEffect(() => { if (open) setUp(placeAbove(inputRef.current)) }, [open, list.length, inputRef])
  // C4 (revue mobile) : nombre de suggestions annoncé après une courte pause de frappe, pas à chaque touche
  const [count, setCount] = useState('')
  useEffect(() => {
    const h = window.setTimeout(() => setCount(open ? t('qgi.sugg.count', { n: list.length }) : ''), 500)
    return () => window.clearTimeout(h)
  }, [open, list.length, t])
  return (
    <>
      <ul id={listId} role="listbox" aria-label={t('qgi.sugg.list')} className={'qgi-sugg' + (up ? ' qgi-sugg-up' : '')} hidden={!open} data-testid="qgi-suggestions">
        {list.map((s, i) => (
          <li key={s.item.kind + (s.item.iri ?? s.item.value ?? s.item.label)} id={`${listId}-${i}`} role="option" aria-selected={i === active}
            className={'qgi-opt qgi-k-' + s.item.kind} onMouseDown={(e) => { e.preventDefault(); pick(s) }} onMouseEnter={() => setActive(i)}>
            <Icon name={KIND_ICON[s.item.kind] ?? 'dot'} />
            <span className="qgi-opt-label">{s.item.label}</span>
            {s.match !== s.item.label && <span className="qgi-opt-match">{s.match}</span>}
            <span className="qgi-opt-kind">{t('qgi.kind.' + s.item.kind)}</span>
          </li>
        ))}
      </ul>
      <span className="qgi-sr" role="status" aria-live="polite">{count}</span>
    </>
  )
}

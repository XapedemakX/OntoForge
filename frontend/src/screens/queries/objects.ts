// L100 : fiche d'un objet. Logique sans interface : formes de l'API, clé de source, pile de navigation, affichage des valeurs, requête guidée de départ.
import type { Guided, InlineOrLocal } from './qapi'

export interface ObjSource { endpoint_id?: string; endpoint?: InlineOrLocal; config_endpoint?: string }
export interface ObjType { iri: string; label: string; known: boolean }
export interface ObjValue { value: string; lang: string | null; datatype: string | null }
export interface ObjAttr { iri: string; label: string; known: boolean; values: ObjValue[] }
export interface ObjRef { iri: string; label: string; type: { iri: string; label: string } | null }
export interface ObjLinks { direction: 'out' | 'in'; iri: string; label: string; known: boolean; count: number; anonymous: number; items: ObjRef[] }
export interface ObjCard {
  iri: string; label: string; found: boolean; types: ObjType[]; attributes: ObjAttr[]; facts_truncated: boolean
  links: ObjLinks[]; links_truncated: boolean; links_error: string | null
}
export interface ObjPage { items: ObjRef[]; next: number | null }

/** Une étape du parcours : l'objet, son libellé déjà connu (affiché pendant la lecture) et la source où il a été vu. */
export interface ObjStep { iri: string; label: string; source: ObjSource }
export const tail = (iri: string) => iri.replace(/[#/]+$/, '').replace(/^.*[#/]/, '') || iri
export const sourceKey = (s: ObjSource) => JSON.stringify([s.config_endpoint ?? '', s.endpoint_id ?? '', s.endpoint ?? null])
export const stepKey = (s: ObjStep) => sourceKey(s.source) + '|' + s.iri

export const MAX_TRAIL = 50
/** Suivre un lien : l'objet s'ajoute au parcours ; rouvrir l'objet affiché ne change rien. */
export function follow(trail: ObjStep[], next: ObjStep): ObjStep[] {
  const last = trail[trail.length - 1]
  return last && stepKey(last) === stepKey(next) ? trail : [...trail, next].slice(-MAX_TRAIL)
}

const XSD = 'http://www.w3.org/2001/XMLSchema#'
/** Valeur lisible : dates dans la langue de l'écran, oui / non ; tout le reste tel que la base le contient. */
export function showValue(v: ObjValue, lang: string, yes: string, no: string): string {
  if (v.datatype === XSD + 'boolean') return /^(true|1)$/.test(v.value) ? yes : /^(false|0)$/.test(v.value) ? no : v.value
  const m = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d))?/.exec(v.value)
  if (m && (v.datatype === XSD + 'date' || v.datatype === XSD + 'dateTime' || v.datatype === XSD + 'dateTimeStamp')) {
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
    if (d.getUTCMonth() !== +m[2] - 1) return v.value
    const day = d.toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    return m[4] && !(m[4] === '00' && m[5] === '00') && v.datatype !== XSD + 'date' ? `${day}, ${m[4]}:${m[5]}` : day
  }
  return v.value
}

/** Valeurs dans la langue de l'écran si l'attribut existe en plusieurs langues ; les autres langues restent accessibles à part. */
export function splitLangs(values: ObjValue[], lang: string): { main: ObjValue[]; other: ObjValue[] } {
  const same = values.filter(v => !v.lang || v.lang.toLowerCase().split('-')[0] === lang)
  return same.length ? { main: same, other: values.filter(v => !same.includes(v)) } : { main: values, other: [] }
}

/** Type commun à tous les objets affichés d'une relation : dit une fois dans le titre plutôt qu'à chaque ligne. */
export function commonType(items: ObjRef[]): string | null {
  const first = items[0]?.type
  return first && items.every(i => i.type?.iri === first.iri) ? first.label : null
}

/** Recherche guidée de départ : « je cherche <classe> qui est <objet> ». Rien si la classe n'est pas dans l'ontologie. */
export function guidedFrom(card: ObjCard): Guided | null {
  const c = card.types.find(x => x.known)
  if (!c) return null
  const n = tail(c.iri).replace(/[^A-Za-z0-9_]/g, '')
  const v = /^[A-Za-z]/.test(n) ? n[0].toLowerCase() + n.slice(1) : 'objet'
  return { root: { var: v, class_iri: c.iri }, steps: [], filters: [{ var: v, kind: 'in_values', values: [card.iri], is_iri: true }], select: [], order_by: [], limit: 100, distinct: true }
}

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import fr from './fr.json'
import en from './en.json'

export type Lang = 'fr' | 'en'
const DICTS: Record<Lang, Record<string, string>> = { fr, en }
export type Params = Record<string, string | number>

/** Ajoute des chaînes à un dictionnaire (chunks chargés à la demande, ex. le mini-jeu caché) : évite d'alourdir le bundle principal. */
export function extendDicts(fr_: Record<string, string>, en_: Record<string, string>) { Object.assign(DICTS.fr, fr_); Object.assign(DICTS.en, en_) }

/** Traduit `key` ; repli sur le français puis sur la clé elle-même. `{nom}` est remplacé par params.nom. */
export function translate(lang: Lang, key: string, params?: Params): string {
  let s = DICTS[lang][key] ?? DICTS.fr[key] ?? key
  if (params) for (const [k, v] of Object.entries(params)) s = s.split(`{${k}}`).join(String(v))
  return s
}

/** Langue courante pour le code hors composants (api.ts, messages) ; tenue à jour par le provider. */
let CURRENT: Lang = 'fr'
export const tr = (key: string, params?: Params) => translate(CURRENT, key, params)

/** Traduction fournie par l'hôte (composant QGI), essayée avant les dictionnaires ; undefined : dictionnaire. */
export type Override = (key: string, params?: Params) => string | undefined
type Ctx = { lang: Lang; setLang: (l: Lang) => void; over?: Override }
const LangCtx = createContext<Ctx>({ lang: 'fr', setLang: () => {} })

/** Langue fixée par l'appelant, sans appel au serveur ni effet sur la page : composant QGI posé dans une autre application. */
export function LangProvider({ lang, over, children }: { lang: Lang; over?: Override; children: ReactNode }) {
  CURRENT = lang
  const v = useMemo(() => ({ lang, setLang: () => {}, over }), [lang, over])
  return <LangCtx.Provider value={v}>{children}</LangCtx.Provider>
}

/** Langue de l'interface : français par défaut, remplacée par GET /api/settings → language.ui. */
export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>('fr')
  useEffect(() => {
    // Sans authentification : langue des réglages (settings.language.ui). Avec authentification (L42), la langue est celle du compte,
    // posée par AuthGate dès que la session est connue : on ne lit donc pas les réglages globaux (ils ne servent que de défaut aux nouveaux comptes).
    fetch('/api/auth/session').then(r => (r.ok ? r.json() : null)).then(s => {
      if (s?.enabled) return
      return fetch('/api/settings').then(r => (r.ok ? r.json() : null)).then(x => { const l = x?.language?.ui; if (l === 'fr' || l === 'en') setLangState(l) })
    }).catch(() => { /* backend absent : français */ })
  }, [])
  CURRENT = lang
  useEffect(() => { document.documentElement.lang = lang }, [lang])
  const v = useMemo(() => ({ lang, setLang: setLangState }), [lang])
  return <LangCtx.Provider value={v}>{children}</LangCtx.Provider>
}
/** Hook : `const { t, lang } = useI18n()` puis `t('nav.ontologie')`, `t('dash.stat.classes', { n: 3 })`. */
export function useI18n() {
  const { lang, setLang, over } = useContext(LangCtx)
  const t = useCallback((key: string, params?: Params) => over?.(key, params) ?? translate(lang, key, params), [lang, over])
  return { t, lang, setLang }
}
export const useT = () => useI18n().t

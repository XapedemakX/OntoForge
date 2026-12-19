// L76 : état replié / déplié de la zone « Colonnes, tri et limite », mémorisé par l'utilisateur (navigateur, pas par requête).
export const COLS_KEY = 'ontoforge.q.cols.open.v1'

/** Préférence mémorisée : true = déplié, false = replié, null = jamais choisie (ou stockage indisponible). */
export function readColsPref(store?: Pick<Storage, 'getItem'>): boolean | null {
  try {
    const s = store ?? localStorage
    const v = s.getItem(COLS_KEY)
    return v === '1' ? true : v === '0' ? false : null
  } catch { return null }
}
export function writeColsPref(open: boolean, store?: Pick<Storage, 'setItem'>): void {
  try { (store ?? localStorage).setItem(COLS_KEY, open ? '1' : '0') } catch { /* stockage indisponible : l'état reste en mémoire pour la session */ }
}
/** Déplié par défaut tant que la requête n'a pas de colonnes choisies ; sinon la préférence de l'utilisateur gagne, puis replié. */
export function colsDefaultOpen(chosen: number, pref: boolean | null): boolean {
  return pref ?? chosen === 0
}

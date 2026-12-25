/**
 * Nettoyage des textes affichés (cellules, libellés, noms venus de l'hôte ou de la source). Tout est rendu comme TEXTE (jamais de HTML, jamais de lien : une IRI de résultat
 * peut valoir `javascript:…`). Les caractères de contrôle sont remplacés, la longueur est bornée.
 */
export const MAX_CELL = 1000
// SEC-L83-05 : aussi les marques invisibles et directionnelles (LRM, RLM, ALM, ZWSP, séparateurs de ligne et de paragraphe Unicode,
// BOM, joints et opérateurs invisibles). ZWJ et ZWNJ (U+200C, U+200D) restent : ils servent à l'écriture (emoji composés, persan).
// SEC-L84-02 : aussi les caractères de remplissage ou invisibles (U+00AD, U+034F, U+115F-1160, U+17B4-17B5, U+180B-180F, U+2065,
// U+206A-206F, U+2800, U+3164, U+FE00-FE0F, U+FFA0, U+FFF0-FFFB) et les étiquettes Unicode (U+E0000-E0FFF : « ASCII smuggling »).
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b\u200e\u200f\u2028\u2029\u202a-\u202e\u2060-\u206f\u2800\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\ufffb\u{e0000}-\u{e0fff}]/gu
/** Texte sûr à afficher : contrôles, marques invisibles et bidirectionnelles remplacés, `max` caractères au plus. */
export function safeText(s: string, max = MAX_CELL): string {
  const t = s.replace(CONTROL, '\uFFFD')
  return t.length > max ? t.slice(0, max - 1) + '…' : t
}

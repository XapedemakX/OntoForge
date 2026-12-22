/**
 * Thème de <qgi-view> : liste FERMÉE de variables CSS publiques `--qgi-*` (valeurs claires et sombres par défaut), surcharge par
 * `config.theme.tokens` ou par la feuille de style de la page hôte (`qgi-view { --qgi-accent: … }`). Les valeurs fournies par la
 * configuration sont lues par une grammaire en LISTE BLANCHE propre à chaque jeton (SEC-L83-02) : couleur (hexadécimale, nommée
 * ou fonction de couleur à arguments numériques), longueur (nombre et unité px, rem, em ou %), liste de polices (noms simples ou
 * entre guillemets). Tout le reste est ignoré : aucune image, aucune fonction de calcul, aucune référence à une autre variable,
 * donc aucune requête sortante ni sortie de la déclaration.
 */
export type TokenKind = 'color' | 'length' | 'font'
/** `of` : variable de frontend/src/design/tokens.css remplacée. Valeurs par défaut, claires et sombres : celles d'OntoForge, lues à la construction. */
export interface TokenDef { of: string; doc: string; kind: TokenKind }

export const TOKENS: Readonly<Record<string, TokenDef>> = Object.freeze({
  '--qgi-bg': { of: '--bg', doc: 'fond du composant', kind: 'color' },
  '--qgi-surface': { of: '--panel', doc: 'cartes, champs, tableaux', kind: 'color' },
  '--qgi-surface-2': { of: '--panel2', doc: 'en-têtes, survol', kind: 'color' },
  '--qgi-ink': { of: '--ink', doc: 'texte', kind: 'color' },
  '--qgi-muted': { of: '--muted', doc: 'texte secondaire', kind: 'color' },
  '--qgi-border': { of: '--line', doc: 'bordures', kind: 'color' },
  '--qgi-border-strong': { of: '--line-strong', doc: 'bordure des champs et des puces', kind: 'color' },
  '--qgi-accent': { of: '--accent', doc: 'action principale, onglet actif, relations', kind: 'color' },
  '--qgi-accent-ink': { of: '--accent-ink', doc: 'texte sur la couleur d’accent', kind: 'color' },
  '--qgi-accent-soft': { of: '--accent-soft', doc: 'fond d’un élément actif', kind: 'color' },
  '--qgi-accent-hover': { of: '--accent-hover', doc: 'survol du bouton principal', kind: 'color' },
  '--qgi-ok': { of: '--auto', doc: 'succès, classes reconnues', kind: 'color' },
  '--qgi-ok-soft': { of: '--auto-soft', doc: 'fond associé', kind: 'color' },
  '--qgi-info': { of: '--info', doc: 'information, attributs reconnus, IRI', kind: 'color' },
  '--qgi-info-soft': { of: '--info-soft', doc: 'fond associé', kind: 'color' },
  '--qgi-warn': { of: '--review', doc: 'avertissements, valeurs reconnues', kind: 'color' },
  '--qgi-warn-soft': { of: '--review-soft', doc: 'fond associé', kind: 'color' },
  '--qgi-danger': { of: '--lost', doc: 'erreurs, NON, mots non reconnus', kind: 'color' },
  '--qgi-danger-soft': { of: '--lost-soft', doc: 'fond associé', kind: 'color' },
  '--qgi-mascot': { of: '--krakie', doc: 'filets et bulles de la Devinette', kind: 'color' },
  '--qgi-code-bg': { of: '--code-bg', doc: 'fond des éditeurs', kind: 'color' },
  '--qgi-radius': { of: '--r-md', doc: 'rayon des angles', kind: 'length' },
  '--qgi-font': { of: '--sans', doc: 'police (celle de la page par défaut)', kind: 'font' },
  '--qgi-font-mono': { of: '--mono', doc: 'police du code', kind: 'font' },
  '--qgi-target': { of: '--tap', doc: 'taille des cibles au doigt', kind: 'length' },
})

const NAME = /^--qgi-[a-z0-9-]{1,40}$/
const NUM = String.raw`[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:%|deg|turn|rad)?`
const ARGS = String.raw`\(\s*(?:none|${NUM})(?:\s*[,/]?\s*(?:none|${NUM})){1,4}\s*\)`
/** Grammaires en liste blanche (SEC-L83-02) ; aucune ne laisse passer `(` hors des fonctions de couleur listées. */
const GRAMMAR: Readonly<Record<TokenKind, RegExp>> = Object.freeze({
  color: new RegExp(String.raw`^(?:#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|[a-z]{3,30}|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)${ARGS})$`, 'i'),
  length: /^(?:0|(?:\d{1,4}(?:\.\d{1,3})?|\.\d{1,3})(?:px|rem|em|%))$/,
  font: /^(?:[A-Za-z][A-Za-z0-9 -]{0,40}|"[A-Za-z0-9 _-]{1,40}"|'[A-Za-z0-9 _-]{1,40}')(?:\s*,\s*(?:[A-Za-z][A-Za-z0-9 -]{0,40}|"[A-Za-z0-9 _-]{1,40}"|'[A-Za-z0-9 _-]{1,40}')){0,7}$/,
})
/** Mots-clés CSS globaux ou de couleur système refusés comme couleur (sens différent d'une couleur, ou dépendant de la page) */
const NOT_COLORS = /^(?:inherit|initial|unset|revert|revert-layer|var|calc|env|attr|url|src|image|element|paint|expression)$/i

/** Vrai si `value` est acceptée par la grammaire de `kind` (sans `kind` : par l'une des trois). Longueur bornée à 200. */
export function safeTokenValue(value: unknown, kind?: TokenKind): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 200) return false
  const v = value.trim()
  const ok = (k: TokenKind) => GRAMMAR[k].test(v) && !(k === 'color' && NOT_COLORS.test(v))
  return kind ? ok(kind) : ok('color') || ok('length') || ok('font')
}

/** Jetons acceptés : nom de la liste fermée, valeur sûre. Les autres sont ignorés (et listés dans `rejected`). */
export function safeTokens(tokens: Record<string, unknown> | null | undefined): { accepted: Record<string, string>; rejected: string[] } {
  const accepted: Record<string, string> = {}
  const rejected: string[] = []
  for (const [k, v] of Object.entries(tokens ?? {})) {
    if (NAME.test(k) && Object.prototype.hasOwnProperty.call(TOKENS, k) && safeTokenValue(v, TOKENS[k].kind)) accepted[k] = (v as string).trim()
    else rejected.push(k.slice(0, 60))
  }
  return { accepted, rejected }
}

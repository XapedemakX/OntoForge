/**
 * Thème de <qgi-view> : liste FERMÉE de variables CSS publiques `--qgi-*` (valeurs claires et sombres par défaut), surcharge par
 * `config.theme.tokens` ou par la feuille de style de la page hôte (`qgi-view { --qgi-accent: … }`). Les valeurs fournies par la
 * configuration sont lues par une grammaire en LISTE BLANCHE propre à chaque jeton (SEC-L83-02) : couleur (hexadécimale, nommée
 * ou fonction de couleur à arguments numériques), longueur (nombre et unité px, rem, em ou %), liste de polices (noms simples ou
 * entre guillemets). Tout le reste est ignoré : aucune image, aucune fonction de calcul, aucune référence à une autre variable,
 * donc aucune requête sortante ni sortie de la déclaration.
 */
export type TokenKind = 'color' | 'length' | 'font'
export interface TokenDef { light: string; dark: string; doc: string; kind: TokenKind }

export const TOKENS: Readonly<Record<string, TokenDef>> = Object.freeze({
  '--qgi-bg': { light: '#ffffff', dark: '#0f141b', doc: 'fond du composant', kind: 'color' },
  '--qgi-surface': { light: '#f5f7f9', dark: '#161d27', doc: 'panneaux, en-têtes de tableau', kind: 'color' },
  '--qgi-surface-2': { light: '#e9edf2', dark: '#1f2833', doc: 'survol, onglet inactif', kind: 'color' },
  '--qgi-ink': { light: '#18202c', dark: '#e7ecf2', doc: 'texte', kind: 'color' },
  '--qgi-muted': { light: '#56606f', dark: '#a6b0bd', doc: 'texte secondaire', kind: 'color' },
  '--qgi-border': { light: '#c4ccd6', dark: '#3a4555', doc: 'bordures', kind: 'color' },
  // I4 (revue mobile) : limite des champs de saisie et des listes, contraste non textuel de 3:1 au moins sur --qgi-bg (WCAG 1.4.11)
  '--qgi-border-strong': { light: '#6b7686', dark: '#7d8899', doc: 'bordure des champs (contraste 3:1 au moins)', kind: 'color' },
  '--qgi-accent': { light: '#0f766e', dark: '#2dd4bf', doc: 'action principale, onglet actif', kind: 'color' },
  '--qgi-accent-ink': { light: '#ffffff', dark: '#06201d', doc: 'texte sur la couleur d’accent', kind: 'color' },
  '--qgi-accent-soft': { light: '#dff3f1', dark: '#133b37', doc: 'fond d’un élément actif', kind: 'color' },
  '--qgi-focus': { light: '#1d4ed8', dark: '#93c5fd', doc: 'anneau de focus', kind: 'color' },
  '--qgi-danger': { light: '#b42318', dark: '#fca5a5', doc: 'erreurs, NON', kind: 'color' },
  '--qgi-warn': { light: '#8a5300', dark: '#fcd34d', doc: 'avertissements', kind: 'color' },
  '--qgi-ok': { light: '#166534', dark: '#86efac', doc: 'succès', kind: 'color' },
  '--qgi-role-class': { light: '#dbe7fb', dark: '#1d3557', doc: 'mot reconnu comme classe', kind: 'color' },
  '--qgi-role-relation': { light: '#ebe4fb', dark: '#38295a', doc: 'mot reconnu comme relation', kind: 'color' },
  '--qgi-role-attribute': { light: '#fbefcf', dark: '#4a3913', doc: 'mot reconnu comme attribut', kind: 'color' },
  '--qgi-role-value': { light: '#d9f5e2', dark: '#173f29', doc: 'mot reconnu comme valeur ou individu', kind: 'color' },
  '--qgi-role-unknown': { light: '#fde2e0', dark: '#4d1f1f', doc: 'mot non reconnu', kind: 'color' },
  '--qgi-radius': { light: '8px', dark: '8px', doc: 'rayon des angles', kind: 'length' },
  // sans valeur par défaut : non définie, `font-family: var(--qgi-font)` devient « unset », donc la police héritée de la page
  '--qgi-font': { light: '', dark: '', doc: 'police (celle de la page par défaut)', kind: 'font' },
  '--qgi-font-mono': { light: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', dark: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', doc: 'police du SPARQL', kind: 'font' },
  '--qgi-target': { light: '44px', dark: '44px', doc: 'taille minimale des cibles (44 px au moins, plancher imposé)', kind: 'length' },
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

function decls(mode: 'light' | 'dark'): string {
  return Object.entries(TOKENS).filter(([, d]) => d[mode] !== '').map(([k, d]) => `${k}:${d[mode]};`).join('')
}

/**
 * Déclarations des valeurs par défaut. Elles sont posées sur `:host` : la feuille de la page hôte (`qgi-view { … }`) et le style
 * de l'élément (jetons de la configuration) l'emportent.
 */
export function themeCss(): string {
  return [
    `:host{${decls('light')}color-scheme:light;}`,
    `:host([data-scheme="dark"]){${decls('dark')}color-scheme:dark;}`,
    `@media (prefers-color-scheme: dark){:host([data-scheme="auto"]){${decls('dark')}color-scheme:dark;}}`,
  ].join('\n')
}

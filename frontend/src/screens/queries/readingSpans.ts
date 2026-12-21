// L95 (D-L95-02) : lecture de la phrase, un libellé de plusieurs mots surligné d'un seul tenant (« made by », « Vehicle model »).

export interface SpanToken { start: number; end: number; role: string; use: string | null; iri: string | null }

/** Jetons voisins d'une même entité (même rôle, même IRI non nulle, même usage) séparés seulement par des espaces : un seul segment
 *  [premier, dernier]. Les autres jetons restent seuls. Positions en indices de `text` (le texte affiché). */
export function readingSpans<T extends SpanToken>(tokens: T[], text: string, pos: (t: T) => [number, number] = (t) => [t.start, t.end]): { first: T; start: number; end: number }[] {
  const out: { first: T; start: number; end: number }[] = []
  for (const k of tokens) {
    const [s, e] = pos(k)
    const prev = out[out.length - 1]
    if (prev && k.iri !== null && prev.first.iri === k.iri && prev.first.role === k.role && prev.first.use === k.use && /^\s*$/.test(text.slice(prev.end, s))) {
      prev.end = e
      continue
    }
    out.push({ first: k, start: s, end: e })
  }
  return out
}

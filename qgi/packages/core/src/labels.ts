/** Libellés multilingues (`{ "fr": "…", "en": "…" }`, clé vide = sans langue). */
export type Labels = Readonly<Record<string, string>>

/**
 * Libellé dans la langue demandée : étiquette exacte, puis sa langue de base (« fr » pour « fr-CA »), puis l'anglais, puis sans
 * langue, puis le premier libellé du document ; à défaut `fallback`.
 */
export function pickLabel(labels: Labels | undefined | null, lang: string, fallback = ''): string {
  if (!labels) return fallback
  const base = lang.split('-')[0]
  for (const k of [lang, base, 'en', '']) {
    const v = labels[k]
    if (typeof v === 'string' && v) return v
  }
  const first = Object.values(labels).find((v) => typeof v === 'string' && v)
  return first ?? fallback
}

/** Police d'icônes (Font Awesome Free réduite aux icônes utilisées, embarquée). Une `@font-face` n'agit pas dans un Shadow DOM : la police
 * est posée une fois sur le document, sous un nom à elle, depuis des octets déjà présents (aucune requête, aucun `font-src` à ouvrir). */
import data from 'qgi:icons'

let done = false
export function installIcons(): void {
  if (done || typeof FontFace === 'undefined' || typeof document === 'undefined') return
  done = true
  const raw = atob(data)
  const face = new FontFace('qgi-icons', Uint8Array.from(raw, (c) => c.charCodeAt(0)).buffer, { weight: '900' })
  document.fonts.add(face)
  void face.load().catch(() => undefined)
}

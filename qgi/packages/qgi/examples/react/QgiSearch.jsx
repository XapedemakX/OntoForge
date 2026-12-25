import { useEffect, useRef } from 'react'
import { mountQgi } from 'qgi'

/** <QgiSearch endpoint="/sparql" /> : monte QGI, le démonte avec le composant (compatible StrictMode). */
export function QgiSearch({ endpoint, lang = 'fr' }) {
  const host = useRef(null)

  useEffect(() => {
    // un conteneur neuf par montage : le retirer démonte QGI, même si l'initialisation n'est pas finie
    const box = document.createElement('div')
    host.current.append(box)
    const mounted = mountQgi(box, { endpoint, lang })
    // en cas d'échec, le composant affiche lui-même la cause et un bouton « Réessayer »
    mounted.catch((error) => console.error(error))
    return () => {
      box.remove()
      mounted.then((qgi) => qgi.destroy(), () => {})
    }
  }, [endpoint, lang])

  return <div ref={host} />
}

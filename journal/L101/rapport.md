# L101 : rapport

| Constat | Sévérité | Composant | État |
|---|---|---|---|
| SEC-L101-01 : contrôle de lecture seule contournable (CWE-184, CWE-918) | Moyenne, 6.3 | `localstore/runner.py` (une forme), `@qgi/core` `protocol.ts` et relais | corrigé |
| CVE-2026-150312 : mémoire, PDF piégé | Moyenne, 6.5 | pypdf 7.0.0 | corrigé, 7.2.0 |
| CVE-2026-137940 | non atteignable (ImageMath non utilisé) | Pillow 13.0.0 | aucun correctif disponible, à suivre |

Vérifié pour QGI : requêtes générées au hasard et comparées à Oxigraph. L'ancien contrôle en laissait passer, le nouveau aucune sur 465 000.

Non vérifié : un vrai PDF piégé ; d'autres analyseurs qu'Oxigraph et rdflib (GraphDB, Fuseki, Virtuoso) ; l'instance en ligne.

verdict: OK

Relecteur : secu. Périmètre : échappement des textes, absence d'IRI sur la vue projetée, droits (lecteur `contribute`, scribe, étranger), quatre champs ajoutés à l'API (D-L57-01), identifiant réservé de Krakie. Méthode : lecture de `frontend/src/screens/workshop/*`, `workshop/inbox.py`, `workshop/service.py` (projection, carte), `auth/accounts.py` ; tests d'attaque locaux (backend sur ports 8981 et 8983, `ONTOFORGE_DATA` temporaire, trois comptes factices, navigateur Chromium) ; scripts hors dépôt. Aucun code modifié. Les détails d'exploitation sont dans `journal/securite/revue-L57-2026-11-29.md` (non publié).

bloquants:
  - aucun

Points vérifiés
| Point | Résultat |
|---|---|
| Aucun `dangerouslySetInnerHTML`, `innerHTML`, `insertAdjacentHTML` dans `screens/workshop/` (et test statique) | OK |
| Charges hostiles dans titre de séance, objectif, participants (prénom, rôle), terme, définition, synonymes, exemple, question, point ouvert, règle, proposition, prénom de contributeur, libellés de carte (SVG), bandeau, `document.title`, toasts : poste du BA, restitution, participant, vue projetée | OK : aucun élément créé, aucun gestionnaire `on*`, aucun script exécuté (`window.__xss` jamais posé) |
| Aucune IRI sur la vue projetée (JSON de la projection, événements, DOM) | OK, avec un défaut de principe (SEC-L57-02) |
| Lecteur : `POST /scribe`, écritures d'atelier, `accept`, `reject`, écriture du projet refusés (403), même avec le siège d'un autre ; retrait de la proposition d'autrui refusé ; proposition, vote, réaction acceptés | OK |
| Étranger : atelier, projection, flux, file : 404 | OK |
| Champs `agent`, `author`, `status`, `result_id`, `kind: krakie` envoyés par un lecteur | OK : 422 `unknown_field` ou valeur refusée ; `author` est toujours le compte de la session |
| Projection et `votes.changed` : totaux seuls, aucun nom, `pending` sans auteur | OK |

Constats
| Id | Titre | Gravité | CWE | Statut |
|---|---|---|---|---|
| SEC-L57-01 | Prénoms des votants (et identifiant du compte à défaut) lisibles par tout membre via `GET …/workshop` et `GET …/inbox` | faible (CVSS 3.1 4.3 si l'on compte un lecteur comme attaquant : AV:N/AC:L/PR:L/UI:N/S:U/C:L/I:N/A:N) | CWE-200 | ouvert |
| SEC-L57-02 | Un identifiant « krakie » n'est pas réservé ; une contribution de ce compte s'affiche avec l'avatar et le nom de Krakie | faible (exige un administrateur) | CWE-290 | ouvert |
| SEC-L57-03 | Prénom libre : « Krakie » ou le nom d'un autre membre acceptés ; un vote peut être attribué à un autre | faible | CWE-290 | ouvert |
| SEC-L57-04 | La carte projetée peut montrer une quasi-IRI (`local_name` d'une IRI qui finit par `/` donne `//hôte/…`) pour une classe du modèle sans libellé | info | CWE-200 | ouvert |

## Réponse à la question posée : prénoms des votants
Non acceptable tel quel, à restreindre au scribe. Les raisons : (1) le contrat dit « pour le poste du scribe », et l'écran participant n'affiche que des totaux : l'API en donne plus que l'écran, ce qui est un contournement par les outils du navigateur, pas par l'interface ; (2) une réaction « pas d'accord » nominative lisible de tous les collègues pousse à ne plus s'exprimer, ce qui ruine l'intérêt de l'atelier ; (3) à défaut de prénom, c'est l'identifiant du compte qui sort. Correction minimale : `inbox.view()` et `GET …/workshop` ne joignent `names` que si l'appelant tient la main (`holds_pen` avec `X-Workshop-Seat`, déjà employé pour le retrait), sinon totaux seuls ; test : un lecteur n'obtient aucune clé `names`. Dire dans le guide que le scribe voit les prénoms. Déjà exposé depuis L56 (hors périmètre de ce lot) : `author` (identifiant du compte) des propositions en attente et traitées, visible de tout membre ; à traiter avec le même correctif si l'on veut un atelier sans identité côté lecteur.

## Correctifs proposés (pour un lot dédié)
- SEC-L57-02 : ajouter `krakie` (et `agent`) à `RESERVED` de `auth/accounts.py` et refuser les comptes de configuration du même nom ; en L58, signer les contributions de Krakie par un champ posé par le serveur seul, plutôt que par `author`. Côté écran, ne reconnaître Krakie que par ce champ (aujourd'hui `author === 'krakie'` suffit, `logic.ts::isKrakie`).
- SEC-L57-03 : refuser en `bad_first_name` les prénoms égaux (insensible à la casse) à « krakie » ; pour l'attribution, afficher chez le scribe le compte à côté du prénom saisi, ou ignorer `name` pour les votes (il ne sert qu'à l'affichage).
- SEC-L57-04 : dans `concept_map.label`, si le repli contient `:` ou `//`, afficher « ? » ; test : classe sans libellé d'IRI `http://ex.org/`.

Autres observations (info) : CSP `script-src 'self'` en place (défense en profondeur) ; `decodeURIComponent` d'une route `#/projection/%E0%A4%A/…` lève `URIError` et vide l'application (auto-déni, sans effet sur autrui) → `try/catch` dans `projectionRoute` ; `tr()` substitue en cascade les `{…}` contenus dans une valeur (texte seul) ; le prénom saisi par le participant est gardé en `localStorage` (`of.ws.name`), à vider à la déconnexion sur un poste partagé.

skill: skills/audit-securite-cve-cwe : « vérifier ce que l'API renvoie à un lecteur par rapport à ce que l'écran affiche, et que tout identifiant réservé l'est dans le magasin de comptes ».

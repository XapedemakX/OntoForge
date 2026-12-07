# Revue de sécurité L58-L59 (branche integration/L58-L59), avant déploiement public Cloud Run

Revue du 07/12/2026, par l'agent secu. Code applicatif non modifié. Les reproductions sont des tests dans
`backend/tests/test_l59_secu_wall.py`, `test_l59_secu_exports.py`, `test_l59_secu_krk.py` (non committés ici : un constat ouvert y est
un `xfail(strict=True)` qui passera au rouge, donc à retirer, quand le défaut sera corrigé). Résultat : 0 échec, 8 xfail (constats ouverts).
Aucun détail d'exploitation n'est donné ici ; se reporter aux tests.

**Verdict : pas de constat bloquant. 8 constats « à corriger » (aucun critique ni élevé), dont 3 à traiter avant d'ouvrir à des comptes
nombreux (08, 09, 04).** Le déploiement avec comptes créés par un administrateur (`ONTOFORGE_AUTH=password`, fixé dans le Dockerfile) est acceptable en l'état.

## Constats

| Id | Sujet | Gravité (CVSS 3.1 / CWE) | Verdict |
|---|---|---|---|
| SEC-L59-01 | Mur : aucun quota par auteur ; un lecteur peut occuper tout le plafond de post-it ou de liens d'une séance (`workshop/board.py` `add_note`, `add_link`, `_cap`) | moyen, 4.3 `AV:N/AC:L/PR:L/UI:N/S:U/C:N/I:N/A:L`, CWE-770 | à corriger |
| SEC-L59-02 | `ai_enabled` modifiable par tout éditeur tenant la main (`api/workshop.py` `put_settings`, `krakie.update_settings`) : les textes de l'atelier partent chez le fournisseur sans accord du propriétaire ; l'entrée du journal est un « workshop » générique | moyen, 4.3, CWE-285 | à corriger (ou décision explicite de Jerem : éditeur autorisé) |
| SEC-L59-03 | IA : 10 appels/min par projet, aucun plafond quotidien ni par compte ; `provider_id` laissé au choix de l'éditeur (tout fournisseur configuré) (`workshop/krakie_ai.py` `run`) | faible, 3.1, CWE-770 | à corriger |
| SEC-L59-04 | IA : les règles, termes et définitions envoyés ne tiennent pas compte de leur niveau de classification (`krakie_ai.payload`) | moyen, 5.3 `AV:N/AC:L/PR:L/UI:N/S:U/C:L/I:N/A:N`, CWE-200 | à corriger |
| SEC-L59-05 | .krk : une archive peut porter `workshop.settings.ai_enabled = true` dans le projet importé (`projects/krk.py` `import_archive`) | moyen, 4.3, CWE-345 | à corriger |
| SEC-L59-06 | SSE : l'événement `contribution.added` diffuse le prénom saisi par le proposant, contre le contrat « jamais de prénom dans le flux » (`api/workshop.py` `contribute`). Le front ne l'affiche pas ; seuls les membres du projet reçoivent le flux | faible, 3.1, CWE-359 | à corriger |
| SEC-L59-07 | Logo SVG très imbriqué (au-delà d'environ 500 niveaux) : `RecursionError`, donc réponse 500 (`workshop/exports_template.py` `_svg_to_png.rebuild`, hors du `try`) ; éditeur seulement | faible, 3.1, CWE-674 | à corriger |
| SEC-L59-08 | Exports Word/PDF : rendu synchrone sans plafond de concurrence. Projet au maximum permis (500 règles, 1 500 termes) mesuré à 8 à 26 s de calcul par export en local ; 12 exports/min par compte, ouverts aux lecteurs ; instance unique | moyen, 5.3 `A:L`, CWE-400 | à corriger (avant ouverture large) |
| SEC-L59-09 | .krk : amplification mémoire. Une archive de 200 Kio (7 Mio de JSON décompressé) fait allouer environ 130 Mio côté Python (RSS +130 à +260 Mo) avant refus, contre la place de 124 Mo prévue ; la marge de `env.yaml` est de 115 Mo | moyen, 4.3, CWE-789 | à corriger |
| SEC-L59-10 | .krk : l'import ne rejoue pas les bornes de saisie (longueur des textes du mur, coordonnées) (`krk.validate`, `_check_texts`) | faible, 3.1, CWE-20 | à corriger |

### Correctifs minimaux proposés

- 01 : quota par auteur (par exemple 100 post-it et 50 liens par compte et par séance) dans `add_note` / `add_link`.
- 02 : réserver l'activation au propriétaire, ou garder l'éditeur mais écrire une action de journal `ai_enabled` et l'afficher au propriétaire. Décision à prendre.
- 03 : plafond quotidien d'appels par projet (variable d'environnement) ; ignorer `provider_id` du corps et n'utiliser que le fournisseur par défaut des réglages.
- 04 : exclure de `payload` ce qui dépasse un niveau de classification (réglage de projet, défaut : tout ce qui est classifié au-dessus du premier niveau).
- 05 : remettre `ai_enabled` à faux à l'import (message d'avertissement `krk_ai_reset`).
- 06 : retirer `name` de l'événement `contribution.added`.
- 07 : encadrer la reconstruction par `try/except RecursionError`, ou limiter la profondeur (par exemple 100) pendant `rebuild`.
- 08 : sémaphore de rendu (1 ou 2 places, 503 + `Retry-After`), et mise en cache du résultat par révision du projet et de la langue.
- 09 : plafonds propres à `workshop/board.json` et `workshop/inbox.json` (2 Mo) et `ONTOFORGE_KRK_MAX_UNCOMPRESSED_MB` à 4 ; compter les éléments avant le parsing complet.
- 10 : rejouer `service.clean` / `_coord` sur les textes et coordonnées du tableau et de la file à l'import.

## Ce qui a été attaqué et tient (acceptable)

- **Mur** : l'auteur est toujours le compte de session ; tout champ d'auteur, de statut ou de signature dans le corps est refusé (`unknown_field`). Un lecteur ne modifie ni ne supprime le post-it, le lien ou la gommette d'autrui, ne crée ni groupe ni décision, ne prend pas la main ; un étranger reçoit 404 partout. Les cascades (suppression d'un post-it : liens et gommettes retirés, événements émis) sont cohérentes. Débit de création borné (429).
- **Krakie** : astuces et IA refusent d'abord le lecteur (403) et l'étranger (404), puis exigent la main (409) ; sans activation, aucun fournisseur n'est résolu et rien ne part ; données envoyées limitées aux textes métier (ni compte, ni prénom, ni identifiant de projet, ni URL) ; le contenu des post-it est encadré et les balises de fermeture neutralisées ; la sortie du modèle ne peut ni signer comme un humain, ni atteindre le mur, ni déclencher une action (toujours au bac, signée) ; débit 10/min vérifié ; l'erreur du fournisseur est bornée.
- **Fiche de règle** : les valeurs, noms d'entité et d'attribut hostiles restent dans des littéraux ou sont remplacés par des IRI sûrs ; le Turtle reste valide avec une seule forme, le SPARQL reste une seule requête ; brouillons marqués « à relire », jamais appliqués ; RuleCard sans compte.
- **Exports** : Word sans lien, sans macro, sans champ hors numéros de page ; PDF sans JavaScript, lien ni pièce jointe, balises affichées comme du texte ; noms de fichier assainis ; formats, langue et portée validés ; débit 12/min ; droits : lecture pour les membres, écriture du gabarit réservée aux éditeurs.
- **Logo** : toujours ré-encodé en PNG ; XXE, entités récursives, XInclude, script, `style`, `image`, `use`, `foreignObject`, polyglotte JPEG, PNG tronqué ou de dimensions mensongères, PNG de plus de 12 Mpx refusés proprement (sauf 07).
- **.krk** : 14 formes de noms hostiles (casse, zéro large, bidi, `..`, absolu, antislash, NUL) refusées sans rien écrire sur le disque ; lien symbolique, taille d'en-tête falsifiée, bombes (un fichier, nombre de fichiers, total), versions de format non entières ou futures, manifeste dupliqué ou incohérent : refusés. Jamais d'écrasement : un étranger qui rejoue l'identifiant d'un projet obtient un nouveau projet qui lui appartient ; un membre non administrateur d'un autre projet n'y a aucun accès. Export de lecteur : ni bac de Krakie, ni file de contributions, auteurs de gommettes pseudonymisés, aucun secret ni compte.
- **SSE** : flux limité au projet et aux membres (404 après retrait), coupure à la perte d'accès au battement suivant (15 s), places par compte, par projet et totales.

## Remarques (info, aucune action requise ou à décider)

- Un lecteur voit les identifiants de compte et prénoms des auteurs de post-it, de liens et de propositions : cohérent avec l'API existante, et l'export lui rend la même chose. L'écran projeté, lui, n'en montre pas (testé).
- L'export d'un lecteur contient `annex/ops-history.json` (états antérieurs de l'ontologie) alors que l'API n'en donne que les libellés : le lecteur a déjà accès à l'ontologie courante et aux versions publiées, impact faible ; à retirer de la portée lecteur si l'on veut un export strictement égal à l'API.
- Les champs d'attribution d'une archive (logins d'auteurs de post-it, gommettes) ne sont pas vérifiés : un importeur peut y mettre le login d'un tiers ; sans droit sur le projet, mais l'attribution sera affichée si le tiers y est invité plus tard. Faible.
- `krk_id_changed` confirme à l'importeur qu'un identifiant qu'il propose existe déjà ; les identifiants sont aléatoires (6 caractères hexadécimaux après le nom), énumération non réaliste mais à garder en tête.
- `post_logo` est `async` et décode l'image dans la boucle d'événements (quelques centaines de ms au pire, flux SSE gelés pendant ce temps) ; `Image.MAX_IMAGE_PIXELS` est modifié globalement par le module.
- Limiteurs, rythme des astuces, main du scribe et tampon d'événements sont en mémoire : exacts seulement avec `--max-instances 1` (déjà noté dans `defauts.md`).
- Lu mais non testé : le niveau `contribute` ne passe pas par le verrou « collab.json illisible » réservé aux écritures (un lecteur peut encore poser des post-it si le fichier de partage est corrompu). Faible.
- Hors périmètre, constaté au passage : `dangerouslySetInnerHTML` dans `frontend/src/screens/bmap/BusinessMap.tsx:289`, `Legend.tsx:33`, `Analysis.tsx:248` et `analysis/Deck.tsx:98` (hérité, non relu dans cette revue).

## Non vérifié

Rendu du front (échappement des post-it), en-têtes et CSP nginx, comportement réel d'un fournisseur d'IA (seul `mock` utilisé, aucun appel réseau), chronométrage sur Cloud Run (les durées de SEC-L59-08 sont locales), et l'application effective de `env.yaml` à la révision déployée (à contrôler : `ONTOFORGE_KRK_*` ; sans lui les plafonds par défaut sont 32 / 256 / 64 Mo).

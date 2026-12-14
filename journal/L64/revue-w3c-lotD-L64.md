# Revue w3c, lot L64 (D14, langues SHACL D06, N02/N03, références L64e)

Relecture en lecture seule sur main (20c191d). Verdict : **à corriger** (1 point moyen bloquant sur la référence de section, 2 moyens sur D14 et uniqueLang, le reste mineur). Aucun écart de sémantique OWL 2 bloquant dans le code relu.

## 1. D14, liste de référence possible (data.py, D-L64-04)

| # | Constat | Gravité | Correction proposée |
|---|---|---|---|
| 1.1 | `hidden_list` filtre sur la portée déclarée (`v.range`), mais une portée absente ou `rdfs:Literal` laisse passer des littéraux typés (`xsd:integer`, `xsd:date`, `xsd:boolean`, `xsd:decimal`) : `Fact.datatype` n'est jamais lu. L'exclusion des nombres et dates n'est donc effective que pour les propriétés à portée déclarée. | Moyenne (faux positifs) | Rejeter toute valeur dont `f.datatype` n'est pas `None`, `xsd:string`, `xsd:normalizedString` ou `xsd:token` (RDF 1.1 Concepts §3.3 : un littéral simple est `xsd:string`). Ajouter un test portée absente + valeurs `"1"^^xsd:integer`. |
| 1.2 | Seuils : 5 individus, 2 à 10 valeurs, répétition moyenne >= 2. Avec 5 individus et 2 valeurs, un prénom, un nom de famille ou un code postal répété passe. Le seuil de répétition porte sur les faits, pas sur la couverture. | Faible | Ajouter une borne de longueur (valeur <= 40 caractères, <= 3 mots) et exiger `carriers >= 3 * distinct` (soit 6 individus pour 2 valeurs). La phrase « proposition, pas déduction » est correcte (monde ouvert) et à garder. |
| 1.3 | Exclusion `owl:oneOf` : lue via `range_expr`, correct (DataOneOf, OWL 2 SS §7.4 ; mapping RDF : `rdfs:Datatype` + `owl:oneOf`). `sh:in` : lu seulement sur les formes dont le chemin est le prédicat ; une forme `sh:or` de `sh:hasValue` ou une portée sous-propriété n'est pas vue. | Faible | Acceptable ; documenter. |
| 1.4 | Le message cite `owl:oneOf` et `sh:in` comme équivalents. Ils ne le sont pas : `owl:oneOf` en portée est un axiome (une autre valeur rend le graphe incohérent en DL), `sh:in` est une contrainte de validation (SHACL §4.8.3, appartenance exacte au sens de l'égalité de termes RDF : `"4"^^xsd:integer` ne vaut pas `"04"^^xsd:byte`). | Faible | Ajouter au guide : `owl:oneOf` pour une liste qui fait partie du sens, `sh:in` pour une validation de données. Note de profil : DataOneOf n'est pas libre dans tous les profils (EL limite à un seul littéral : À VÉRIFIER dans OWL 2 Profiles §3). |
| 1.5 | `if f.lang or f.is_iri: return None` annule toute la propriété à la première valeur à langue : comportement sûr, cohérent avec D06. | Aucune | RAS. |

## 2. Langues SHACL du lot B (D06, `lang_plan`, `lang_matches`, `normalize_ranges`)

Texte de référence : SHACL §4.4.4 (`sh:languageIn`) et §4.4.5 (`sh:uniqueLang`).

| # | Constat | Gravité | Correction proposée |
|---|---|---|---|
| 2.1 | `lang_matches` est conforme à `langMatches` (RFC 4647 §3.3.1, filtrage de base) : `*` couvre toute étiquette non vide, `en` couvre `en-GB`, casse ignorée. `normalize_ranges` (minuscules, plage couverte retirée, `*` absorbe) est correct. Les valeurs sans étiquette échouent bien `sh:languageIn` (SHACL §4.4.4), ce que le code traite en ne comptant que les valeurs étiquetées. | Aucune | RAS. |
| 2.2 | **`sh:uniqueLang` et plage plus large que l'étiquette.** SHACL §4.4.5 compte une violation par étiquette non vide utilisée par au moins deux valeurs. Avec `languageIn ("en")`, `"a"@en` et `"b"@en-GB` sont deux étiquettes distinctes : valides ensemble. Or `lang_plan` range `en-GB` sous la propriété `en` et déclare « propriétés par langue scalaires » : deux valeurs seraient écrasées. | Moyenne (perte de donnée silencieuse) | Si `unique` et `covered` non vide (étiquettes observées différentes de la plage qui les couvre), ne pas déclarer scalaire et ajouter une note « uniqueLang compte par étiquette exacte : en et en-GB peuvent coexister ». Test : deux valeurs `en` et `en-GB`. |
| 2.3 | **Union de plusieurs `sh:languageIn`.** Plusieurs formes sur le même chemin et les mêmes nœuds cibles s'appliquent en conjonction (SHACL §2.1.1, §3.4) : l'ensemble valide est l'intersection, pas l'union. L'union est un choix d'outillage (une propriété par langue pour tout porteur) et la note « union retenue » est honnête. Si les formes visent des classes différentes, l'union est défendable. | Faible à moyenne | Garder l'union comme choix, mais préciser la note : « les formes s'appliquent en conjonction : l'intersection serait la stricte validité ». Si l'intersection est vide pour un même `sh:targetClass`, ajouter un constat (aucune valeur ne peut valider). |
| 2.4 | `sh:uniqueLang` pris dès qu'une seule forme du prédicat le porte, même si les autres formes (autre classe cible) ne l'ont pas. | Faible | Ne le retenir pour toutes les classes que si toutes les formes du prédicat le portent, sinon note. |
| 2.5 | `import_shapes.py` : `sh:languageIn` accepte n'importe quel membre. SHACL §4.4.4 exige des littéraux `xsd:string` ; un membre IRI ou étiqueté est malformé. | Faible | Avertissement d'import pour tout membre non `xsd:string`. |

## 3. N02 / N03 (naming.py)

| # | Constat | Gravité | Correction proposée |
|---|---|---|---|
| 3.1 | Ordre `skos:prefLabel` puis `rdfs:label`, boucle externe sur la langue (langue de référence, puis sans étiquette, puis n'importe laquelle). Un `rdfs:label@en` bat donc un `skos:prefLabel` sans étiquette, et un prefLabel dans une autre langue perd contre un rdfs:label sans étiquette. Conforme à D-L64-01 (langue d'abord) et déterministe (tri). Le choix est défendable : la langue de référence prime sur la propriété. | Aucune | Documenter l'ordre exact dans le guide (langue, puis propriété). |
| 3.2 | Plusieurs `skos:prefLabel` de même langue (violation de S14, SKOS Reference §5.4, déjà signalée par BP27) : le tri alphabétique choisit un seul texte. Déterministe mais arbitraire. | Faible | Mentionner dans le constat N02 « plusieurs prefLabel : BP27 » quand c'est le cas. |
| 3.3 | `_OPAQUE` contient `[^A-Za-z]+` : un nom local en écriture non latine (cyrillique, CJK, grec) est tenu pour opaque, puis remplacé par un libellé. Faux positif, et inconsistant avec la translittération ASCII. | Faible à moyenne | Remplacer par « aucune lettre Unicode » : `not re.search(r"[^\W\d_]", local)`. |
| 3.4 | `[A-Z]{1,4}\d{2,}` marque aussi `ISO9001`, `RFC2119` (noms lisibles). | Faible | Acceptable (proposition seulement, `keep_iri` possible). |
| 3.5 | `skos:prefLabel` utilisé comme annotation sur une entité OWL : OWL 2 DL exige que la propriété d'annotation soit déclarée (OWL 2 Mapping to RDF Graphs §3.1.2 / SS §10.2 : À VÉRIFIER pour le numéro). Le vocabulaire SKOS la déclare `owl:AnnotationProperty`, donc OK si SKOS est importé ou déclaré. | Faible | Rien à corriger dans la lecture ; l'export doit déclarer `skos:prefLabel a owl:AnnotationProperty` quand il en émet. |
| 3.6 | N03 : sujet = IRI de l'ontologie ou `urn:ontoforge:project`. Pas de conflit avec une entité sauf punning du nom d'ontologie. | Aucune | RAS. |

## 4. Références de sections (OWL 2 Structural Specification, WebFetch du 14/12/2026)

Numérotation vérifiée : §8.1.1 Intersection, §8.1.2 Union, §8.2.2 Universal Quantification, §8.3.1 Minimum Cardinality (objet), §8.3.2 Maximum, §8.3.3 Exact (la §8.3 n'a que trois sous-sections), §8.5.1 Minimum Cardinality (données), §9.2.2 Equivalent Object Properties, §9.2.4 Inverse Object Properties, §9.2.5 Object Property Domain, §9.2.6 Object Property Range, §9.2.11 Symmetric Object Properties, §11.1 Property Hierarchy and Simple Object Property Expressions, §11.2 The Restrictions on the Axiom Closure.

| Référence citée | Statut | Correction |
|---|---|---|
| BP17 : §9.2.4, §9.2.11 | Exacte | |
| BP18 : §9.2.4, §9.2.11, §11.2 | Exacte, à compléter | Ajouter §11.1 (définition des propriétés simples) : « §11.1, §11.2 ». |
| BP19 : §9.2.4, §9.2.5, §9.2.6 | Exacte | |
| BP20 : §9.2.2 | Exacte | |
| BP21 : §9.2.5, §9.2.6 | Exacte | |
| BP22 : §9.2.4 | Exacte | |
| BP23 : §8.1.2, §9.2.5, §9.2.6 | Exacte | |
| **BP24 : §8.3.4 (DataMinCardinality)** | **ERRONEE** (bloquant selon TEAM.md : écart de référence) | **§8.5.1** (DataMinCardinality). Corriger `design_checks.py` ligne 43 et les guides fr/en si repris. |
| BP24 : §8.3.1 | Exacte pour ObjectMinCardinality | Le texte de §8.3.1 ne dit pas que `min 0` est trivial ; c'est une conséquence de la sémantique. Reformuler « conséquence de §8.3.1 ». |
| BP25 : §8.2.2, §9.2.6 | Exacte | |
| BP26 | Sans norme, correctement dit | |
| BP27 : S14 (§5.4), BP28 : S27 (§8.4) | Exactes (SKOS Reference §5.4 et §8.4 Integrity Conditions ; la note §8.6.10 traite aussi de S27) | |
| `profiles.py` ligne 407 : « §8.1.1 (ObjectUnionOf / ObjectIntersectionOf) » | Partielle | ObjectIntersectionOf = §8.1.1, ObjectUnionOf = §8.1.2 : écrire « §8.1.1, §8.1.2 ». |
| `profiles.py` ligne 407 : « §7.1 (DataUnionOf / DataIntersectionOf) » | À vérifier (je lis §7.1 = intersection, §7.2 = union) | Écrire « §7.1, §7.2 » après contrôle. |
| `ops.py` : §7.4 DataOneOf | Exacte (§7.4 Enumeration of Literals) | |

Références SHACL citées dans cette revue : §4.4.4 `sh:languageIn`, §4.4.5 `sh:uniqueLang`, §4.8.3 `sh:in`, §2.1.1 et §3.4 (conjonction des contraintes).

## Ordre de correction
1. BP24 : §8.3.4 vers §8.5.1 (et `profiles.py` §8.1.1/§8.1.2, §7.1/§7.2).
2. D14 : filtre sur `Fact.datatype` (1.1).
3. D06 : `uniqueLang` avec plage plus large que l'étiquette (2.2).
4. Notes sur l'union et la conjonction (2.3, 2.4), N02 non latin (3.3), seuils D14 (1.2).

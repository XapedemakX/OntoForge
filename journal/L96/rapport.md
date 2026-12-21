# L96 : rapport (21/12)

Contrat : `lots/L96.md`. Décisions : D-L96-01 à 04 (`journal/decisions.md`). Limites : `journal/L96/defauts.md`.

## Ce qui change

1. **Négation.** « Model without made by renault » échouait : le lien était nié, puis le filtre portait sur une variable niée, ce que la validation refuse. Le lien nié et ses critères passent maintenant ensemble dans `logic`, comme condition liée niée (`_nest_negations`), d'où un seul `NOT EXISTS`. « not », « pas » et « non » s'ajoutent à « without » et « sans ». Le résultat comprend les éléments sans aucun lien (un modèle sans marque n'est pas « fabriqué par Renault »).
2. **Négation non appliquée.** Le mot est toujours signalé sous la barre, jamais ignoré en silence.
3. **Mot à la fois classe et valeur.** « made by engine » lit la marque « Engine », car la relation attend une marque ; « has engine » garde la classe.
4. **Libellé de relation écrit en entier.** « part of » est la relation, surlignée d'un bloc, si elle peut s'appliquer aux classes de la phrase.
5. **`<qgi-view>`.** Le bundle complet est confirmé par défaut ; c'était déjà le fichier déclaré.

Même comportement dans la référence Python et le cœur TypeScript.

## Vérifications

| Vérification | Résultat |
|---|---|
| front : build et tests | OK ; 207 passés |
| `qgi` : tests | cœur 310 passés ; ui 108 passés |
| `compare_ts_py.mjs --n 1500`, graines 37 et 74 | 0 écart non attendu |
| `export_fixtures.py --check` | fixtures à jour, aucune phrase positive modifiée |
| recette navigateur `tools/recette/l96_negation.mjs` | 5/5, captures `journal/L96/screens/` |
| suite backend complète | 3 856 passés au premier passage, en tranches ; les 19 échecs restants viennent des tests ou de l'environnement (18 corrigés puis rejoués verts, 1 instable vert seul) : `journal/L96/revue-doc.md` |

## Points ouverts

- **Relecture sécurité non faite.** Elle est d'usage quand l'analyse de phrase change. Le texte tapé suit le même chemin qu'avant vers le SPARQL (`guided.to_sparql`), sans nouvelle route ni nouveau droit, mais personne d'indépendant ne l'a vérifié.
- D-L96-03, précision à confirmer par Jerem : « Part part of vehicle » garde la classe Part, car `partOf` relie deux pièces.
- Documentation vérifiée le même jour : `journal/L96/revue-doc.md`.

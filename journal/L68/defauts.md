# L68 : défauts et écarts restants après la revue SPARQL

| Point | Constat | Gravité |
|---|---|---|
| T8 bis « modèles de Toyota » | Valeur séparée de la classe par « de » : non comprise (note, résultats gardés). Attendu 1 ligne via `madeBy`. | moyenne |
| T15 ter « vehicles registered before 2020 » | « registered » non rapproché de « first registration date » : nombre et mot signalés, résultats gardés. | moyenne |
| T7 « Renaut or Toyta » | Fautes dans des valeurs absentes de l'ontologie : 0 ligne, sans note (la tolérance ne porte que sur le vocabulaire). | mineure |
| T17 « vehicles "é" » | 5 lignes : le repli d'accents fait de « é » un « e ». Écart assumé (R4), la revue attendait 0. | info |
| B7 | Fuseaux horaires et `xsd:date` face à `xsd:dateTime` ; `YEAR()` non utilisé. Aucun symptôme sur automaint. | moyenne |
| B9 | `REGEX` sans index (balayage) ; pas de clé repliée stockée dans le triplestore local. | mineure |
| Divergence `i` | « İ » : rdflib et Oxigraph ne s'accordent pas. Sans objet sur les données de démo. | info |
| Chemins | `queries/search.py` grossit (L65 à L68) : la grammaire mériterait un découpage en module de règles. | info |

# Cinq sources à lire en premier

Pour Jerem ou l'expert concerné. Corpus « Semantic approach », 7 déc. 2026. Identifiants : voir [evaluation.md](evaluation.md).

1. **S42 — note de recommandations de modélisation (nom masqué, contexte client).** Environ vingt minutes. C'est la source la plus directement utile : elle montre un consultant qui reprend une ontologie de projet pas à pas (union en domaine, restrictions locales, couches « tel quel » et extension, SHACL à plat, listes de référence cachées, deux façons de documenter le mapping). Quatre recommandations du rapport en viennent (R3, R4, R10, R15). **Confidentielle : à lire, jamais à citer ni à diffuser.**

2. **S44 — `SHACL-v5-en.pdf`, formation SHACL.** Trente minutes, exercices compris. Explique clairement où passer la frontière entre OWL et SHACL, et classe les règles en quatre familles (structurelle ou métier, source seule ou en contexte). Base de R6 et de R1, et bon support pour expliquer SHACL à un analyste métier.

3. **S07 — `6.2- Consruire des ontologies - Créer des relations.pdf`, avec S04 (taxinomie, nom masqué).** Quinze minutes. Les pièges OOPS! sur les relations et les dix règles de qualité d'une taxinomie, formulés de façon directement vérifiable : c'est le cahier des charges des contrôles R5.

4. **S43 — SHACL 1.2 Core, sections §5.3, §6.5, §6.8.4 et §6.9.1.** Vingt minutes. Contraintes de liste, `sh:reifierShape` (l'équivalent SHACL des propriétés d'arête), `sh:closed sh:ByTypes`, sous-classes lues dans le graphe des shapes. À lire dans la dernière version publiée plutôt que dans la copie du corpus (1er sept. 2025, plus ancienne que celle suivie par la veille). Prépare R8 et P-29.

5. **S18 — thèse « Des graphes de propriétés aux graphes de connaissances », résumé substantiel en français puis §1.2 à §2.2.** Trente minutes. Le meilleur état de l'art du corpus sur l'interopérabilité entre PG et RDF : arêtes multiples contre ensembles de triplets, arêtes datées qu'il ne faut pas affirmer comme des faits, critique de n10s, conversions réversibles. Utile pour la rétro-ingénierie d'un graphe existant (P-15), pour Neptune et pour le test de réversibilité (R13).

En complément, pour l'atelier : **S17** (vidéo d'où vient le terme « Data Therapy »), à comparer avec le Data Therapy Framework v1.1 avant toute communication publique sur le nom.

# Exploration : conduite d'atelier métier dans OntoForge

Auteur : éclaireur produit (agent `scout`), lot L55, 28 nov. 2026. Statut : proposition ; le modèle et l'API sont réalisés en L56 (voir « Réalisé en L56 » en fin de document), les écrans sont réalisés en L57 (voir « Réalisé en L57 »).
Demande de Jerem : un atelier guidé pour recueillir le besoin et faire la première modélisation, mené par un business analyst (BA) qui n'est pas ontologue, en s'appuyant sur les outils d'OntoForge.

Règle de lecture : ce que fait OntoForge aujourd'hui est vérifié dans le dépôt (section du guide ou de `docs/CONTRACTS.md` citée entre parenthèses). Ce qui est proposé est marqué **[à créer]**. Les affirmations sur les méthodes et les outils tiers renvoient aux sources de la section 9 ; ce qui n'a pas été confirmé par une page lue est marqué « à revérifier ».

Précision sur les numéros de lot cités dans la demande : la version SemVer de l'ontologie et sa note de version viennent de **L49** (guide, « Bonnes pratiques : fiche, dépréciation, versions »). **L31** porte sur les versions des normes et des cibles (W3C, Neo4j, Curiosity.Library), pas sur celles de l'ontologie. La raison d'une décision et le dossier de justification viennent de **L47**. C'est cette répartition qui est utilisée plus bas.

---

## 1. Problème et utilisateurs

### Trois personnes, un relais

| Qui | Ce qu'il sait | Ce qu'il attend de l'atelier | Ce qui le gêne aujourd'hui |
|---|---|---|---|
| **BA animateur** (business analyst, consultant fonctionnel, chef de projet MOA) | Animer, reformuler, faire converger un groupe ; écrire des cas d'usage | Sortir avec un besoin clair et un premier modèle qu'il peut montrer, sans devenir ontologue | OntoForge parle OWL : IRI, restrictions, `owl:hasKey`, monde ouvert. Il ne sait pas dire si une chose est une classe, une relation ou une valeur. Il prend ses notes ailleurs (tableau blanc, Miro, Word) |
| **Experts métier** (2 à 8 personnes, opérationnels, responsables de processus) | Leur métier, leurs exceptions, leurs mots | Être compris, ne pas répéter trois fois la même chose, valider ce qui a été dit | Le vocabulaire technique les exclut ; ils ne voient pas le lien entre ce qu'ils disent et le modèle ; les mêmes mots ont plusieurs sens selon le service |
| **Architecte données / ontologue** (l'utilisateur actuel d'OntoForge, souvent en ESN) | OWL, SHACL, property graph, Curiosity, Neo4j | Recevoir un matériau exploitable : termes définis, questions testables, règles, exemples, points ouverts | Il reçoit un compte rendu en prose et des photos de post-it. Il reconstruit tout, perd les nuances (« sauf quand… »), refait des questions déjà tranchées, et ne peut pas justifier au client d'où vient un choix |

### Les irritants, en verbes

1. **Traduire** : le métier dit « un dossier est clôturé quand toutes les pièces sont posées » ; il faut en tirer un terme, une relation, une règle et un exemple, sans que le BA ait à connaître OWL.
2. **Ne pas perdre** : entre l'atelier et le modèle, l'information passe par 2 ou 3 supports (post-it, compte rendu, tableur, ontologie). À chaque copie, les définitions, les contre-exemples et les désaccords disparaissent.
3. **Lever les ambiguïtés** : synonymes (« client », « donneur d'ordre »), homonymes (« contrat » au commercial et au juridique), mots-valises.
4. **Tenir le temps** : un atelier dure une demi-journée ; il faut un déroulé qui avance et un endroit où ranger ce qui ne se tranche pas tout de suite.
5. **Prouver** : savoir à la fin si le modèle répond aux questions du métier (questions de compétence couvertes ou non) et garder la trace de qui a dit quoi.
6. **Reprendre** : l'architecte doit enchaîner sur la conformité, l'arbitrage property graph et la génération sans tout ressaisir.

### Ce qu'OntoForge apporte déjà à ce problème (vérifié)

- Partir d'un document : « Amorcer depuis un document » (L25, guide §13, CONTRACTS §9) propose des questions de compétence avec un badge Couvert / Non couvert et un brouillon dont chaque élément cite son extrait source. Avertissement de confidentialité avec un fournisseur hébergé.
- Partir d'un schéma existant : import SQL, CSV, JSON Schema déterministe avec aperçu obligatoire (L48, guide §3).
- Saisir vite : saisie rapide (une ligne = un axiome), éditeur graphique et Vue liste (guide §5).
- Décrire un terme : la fiche L49 (libellés fr et en, `skos:definition`, `dcterms:creator`, `dcterms:source`, statut `unstable` → `testing` → `stable`, justification `skos:editorialNote`), avec score de complétude.
- Montrer à des non-spécialistes : la Carte métier (L36b, guide §5) avec zones, rôles, scénarios annotés en Markdown, export SVG ou PNG.
- Faire proposer sans imposer : Krakie (L16) répond par des cartes d'action, rien n'est appliqué avant « Appliquer » ; quelques intentions sont comprises sans LLM.
- Tester : requêtes guidées et bibliothèque (L15), triplestore local de test (L19), questions de compétence générées depuis le modèle cible (`queries/competency.py`).
- Tracer : raison en une ligne par décision et dossier de justification (L47), versions SemVer avec note de version (L49), journal d'activité du projet et partage lecteur / éditeur sans temps réel (L40).

### Ce qui manque (constaté dans le dépôt)

- **Pas de questions de compétence saisies par l'utilisateur et conservées.** Les CQ existent seulement générées (depuis le modèle cible, ou depuis un document au moment de l'amorçage). Il n'y a pas d'objet « CQ du métier » avec sa réponse attendue, son auteur, sa priorité et son lien vers une requête.
- **Pas de glossaire distinct de l'ontologie.** Un mot entendu en atelier doit déjà être une classe ou une propriété pour exister. METHONTOLOGY et NeOn commencent pourtant par un glossaire ou un « pré-glossaire » (section 2).
- **Pas de lieu pour les points ouverts** (les « hot spots » d'EventStorming, les cartes rouges d'Example Mapping), ni de commentaires par élément (idée P-18, non réalisée).
- **Pas d'objet « séance »** : déroulé, phase en cours, participants, minuteur, compte rendu.
- **Pas d'ajout d'individus par les opérations** (CONTRACTS §9 : « le moteur d'opérations n'a pas d'`add_individual` ») : les exemples concrets passent par la Vue liste en mise à jour directe.
- **Collaboration limitée** : présence et bandeau par sondage toutes les 20 s, conflit 409 sans fusion (guide §3 « Partager », limites.md). Deux scribes simultanés se gêneront.
- **Krakie avec un vrai LLM n'est pas éprouvée** (limites.md, « Assistant IA »).

---

## 2. État de l'art

### Méthodes d'atelier

| Méthode | Ce qu'elle fait bien | Ce qui manque pour aller jusqu'à une ontologie puis un property graph |
|---|---|---|
| **EventStorming** (Brandolini) | Atelier léger, sans ordinateur, sur un grand mur ; le processus est une suite d'événements métier au passé ; développeurs et experts métier apprennent les uns des autres [1]. Les « hot spots » rendent visibles les conflits, dont les incohérences de langage ; formats Big Picture (10 à 30 personnes et plus), modélisation de processus, conception logicielle [2] | Centré sur le comportement (événements, commandes, politiques), pas sur les définitions ni sur les attributs. Le résultat reste des post-it à ressaisir. Les hot spots sont l'idée à reprendre pour les points ouverts |
| **Domain Storytelling** (Hofer, Schwentner) | Les experts racontent des exemples concrets ; un modérateur les dessine en direct dans un langage pictographique (acteurs, objets de travail, activités, numéros de séquence) en demandant « qui fait quoi, avec quoi, pourquoi », et les experts vérifient tout de suite [3][4] | Un récit = un cas réel, pas une généralisation ; le passage au modèle de domaine est un chapitre à part du livre [4]. Les « objets de travail » sont de bons candidats de classes, et les récits de bons exemples |
| **Questions de compétence et ORSD (NeOn)** | Le document de spécification des exigences (ORSD) fixe l'objectif, le périmètre, les utilisateurs, les usages, les exigences non fonctionnelles et fonctionnelles (les CQ avec réponses d'exemple) et un pré-glossaire tiré des questions et des réponses. Tâches : identifier les CQ en interrogeant les experts (descendante, ascendante ou « middle-out »), les regrouper (tri de cartes, carte mentale), les valider, les prioriser [5] | Méthode d'ingénieur, documentaire ; pas d'outil d'animation. C'est pourtant la meilleure ossature pour notre atelier : objectif → usages → CQ → glossaire → priorités |
| **METHONTOLOGY** | Spécification, puis conceptualisation par « représentations intermédiaires » : glossaire de termes d'abord, puis arbres de classification, diagramme des relations binaires, dictionnaire des concepts, tables d'attributs, d'axiomes, de constantes, d'instances ; cycle par prototypes, sans cascade [6] | Lourd pour un atelier de 3 heures, pensé pour l'ingénieur. Les tableaux intermédiaires sont exactement ce qu'un BA peut remplir avec un vocabulaire simple (terme, « est un », « a un », « est lié à ») |
| **Cartes de concepts** (Novak, IHMC CmapTools) | Concepts reliés par des mots de liaison qui forment des propositions lisibles ; cartes reliées entre elles [7] | Les liens sont libres (aucun typage) ; pas de définitions ni de cardinalités. La « proposition » (concept, verbe, concept) est la bonne forme pour faire dire une relation au métier |
| **Example Mapping** (Cucumber) | Une carte jaune pour l'histoire, bleue par règle, verte par exemple, rouge par question ouverte avec un propriétaire ; environ 25 minutes par histoire [8] | Conçu pour les critères d'acceptation logiciels. Le trio règle, exemple, question est à reprendre tel quel pour la phase « règles et contraintes » |
| **Design thinking** (d.school) | Cinq étapes (comprendre les utilisateurs, définir le problème, idéer, prototyper, tester), non linéaires et itératives [9] | Cadre d'esprit plus que technique de modélisation. Utile pour la phase de cadrage (qui sont les utilisateurs du modèle ?) et pour l'idée de prototype testé en fin de séance |

### Outils

| Outil | Ce qu'il fait bien | Ce qui manque pour notre cas |
|---|---|---|
| **Miro** (et tableaux blancs du même type) | IA qui prépare l'ordre du jour, regroupe les post-it par thème en proposant des titres, résume la séance (décisions, actions) et rédige des courriels de suite [10] | Aucune sémantique : un post-it n'est ni une classe ni une définition ; tout est à ressaisir dans l'outil de modélisation. Mural : non vérifié ici (à revérifier) |
| **WebProtégé** | Édition OWL à plusieurs en temps réel, commentaires rattachés aux entités, fils transformables en tickets, historique de révisions annulables, liens partageables [11] | Destiné à des ontologues ; aucun déroulé d'atelier ; pas de passage vers un property graph. Protégé de bureau : référence OWL, même public |
| **TopBraid EDG** | Glossaires métier (termes hiérarchisés, définitions, contexte d'usage, règles, valeurs permises), copies de travail soumises à approbation, rôles de gouvernance jusqu'au terme [12] | Gouvernance d'entreprise, pas atelier de découverte ; lourd pour un POC. L'idée « glossaire d'abord, modèle ensuite, avec un statut » est à reprendre |
| **metaphactory** | Éditeur visuel d'ontologie destiné aux experts métier, dont le langage visuel correspond à OWL et SHACL ; collaboration avec les parties prenantes ; versions dans Git [13] | Cible RDF ; pas de méthode d'atelier ni d'analyse de transposition vers Curiosity ou Neo4j |
| **Hackolade Studio** | Modèle conceptuel en vue graphe parce que les diagrammes entité-association intimident les métiers ; validation du conceptuel avant le logique et le physique [14] ; glossaires de termes métier liés aux objets du modèle [15] | Pas d'OWL ni de raisonnement sur ce qui se perd ; pas d'aide à l'animation |
| **Gra.fo** | Éditeur visuel et collaboratif en temps réel d'ontologies et de schémas (concepts, attributs, relations, spécialisations), commentaires par élément, import et export RDF/OWL, prise en charge des property graphs (annonce de 2018) [16] | Pas de déroulé d'atelier ni de questions de compétence ; état actuel du produit non vérifié (à revérifier) |
| **OntoChat** (recherche) | LLM pour l'ingénierie des exigences d'ontologie : récits utilisateurs, extraction et analyse de CQ, aide aux tests ; gabarits de prompts (personas, objectifs, scénarios, exemples de données) [17] | Étude sur 10 participants ; écrire de bons prompts reste long même accompagné ; risques d'hallucination rappelés par les auteurs [17] |
| **Génération d'ontologie par LLM, CQ par CQ** (Ontogenia, Memoryless CQbyCQ) | Modéliser une CQ à la fois puis fusionner donne des ontologies jugées suffisantes par des ingénieurs avec les meilleurs modèles [18] | Beaucoup d'éléments superflus, domaines, portées et inverses erronés dans tous les fichiers générés ; revue humaine indispensable [18] |

### Ce que personne ne fait

Aucune des sources lues ne relie dans un même outil : (a) un déroulé d'atelier pour un animateur non ontologue, (b) un glossaire et des CQ conservés avec leur origine, (c) une ontologie OWL qui en découle élément par élément, et (d) l'analyse de ce qui survit dans un property graph. Miro s'arrête aux post-it, WebProtégé et metaphactory supposent un modélisateur, EDG gouverne un glossaire déjà là, Hackolade part du conceptuel sans OWL, OntoChat et Ontogenia sont des prototypes de recherche sans atelier. OntoForge a déjà (c) et (d), et une partie de (b) : c'est son avantage.

---

## 3. Proposition : un atelier guidé en huit phases

### Principes

1. **Le BA ne voit jamais OWL pendant l'atelier.** Il manipule des *termes*, des *questions*, des *phrases* (« un X est un Y », « un X a un Y », « un X est lié à un Y par… »), des *exemples* et des *règles*. La traduction en OWL est faite par OntoForge, visible pour l'architecte. C'est le prolongement de l'idée P-32 (mode atelier client) du carnet.
2. **Un objet, une origine.** Chaque terme, question, règle ou exemple garde qui l'a dit, pendant quelle phase, et la phrase d'origine. À la promotion en classe ou propriété, cette origine va dans `dcterms:source` et `dcterms:creator` de la fiche L49.
3. **Ce qui ne se tranche pas en 2 minutes part dans les points ouverts**, avec un propriétaire (hot spots d'EventStorming [2], cartes rouges d'Example Mapping [8]).
4. **Krakie propose, l'humain décide.** Même règle qu'aujourd'hui (cartes d'action, rien sans « Appliquer »). En atelier, Krakie parle au BA sur son poste, jamais sur l'écran projeté.
5. **L'atelier marche sans LLM.** Le repli déterministe existe déjà pour l'amorçage et pour Krakie ; l'atelier doit rester complet avec `mock`, ce qui règle aussi le cas du client qui refuse un fournisseur hébergé.

### Vue d'ensemble

```
 Préparation (asynchrone, BA)          Atelier (3 h 30 en salle, ou 2 × 2 h à distance)            Suite (asynchrone)
 ───────────────────────────           ─────────────────────────────────────────────────            ──────────────────
 objectif, invités, documents  ──▶  1 Cadrage ▶ 2 Glossaire ▶ 3 Cas d'usage et CQ ▶ 4 Entités  ──▶  relecture experts
 amorçage L25 / import L48          ▶ 5 Exemples ▶ 6 Règles ▶ 7 Priorisation ▶ 8 Restitution        reprise architecte
                                                                                                     ▶ Conformité, Analyse PG
```

Pour chaque phase : ce que voit et fait le BA, ce que font les participants, ce qui est réutilisé, ce qu'apporte Krakie, la trace.

### Phase 1 — Cadrage et objectifs (15 min)

- **BA** : remplit (ou relit, s'il l'a préparé) la fiche de cadrage **[à créer]**, calquée sur l'ORSD de NeOn [5] : objectif en une phrase, périmètre et hors périmètre, utilisateurs du futur graphe, usages (3 à 5 scénarios), contraintes non fonctionnelles (langues, normes, sources de données existantes, sensibilité des données).
- **Participants** : corrigent la phrase d'objectif, citent les usages réels (« le planificateur veut savoir quels véhicules immobiliser la semaine prochaine »).
- **Réutilisé** : l'en-tête de l'ontologie L49 (titre, objectif fr et en, auteurs, contributeurs, mots-clés, sources) reçoit la fiche de cadrage ; l'objectif de l'atelier devient l'objectif de l'ontologie.
- **Krakie** : reformule l'objectif en une phrase testable ; signale un périmètre trop large (« 12 usages pour 3 h : en garder 4 ? »). Limite : elle ne connaît pas le contexte du client, elle ne fait que reformuler.
- **Trace** : fiche de cadrage datée, participants présents (prénom et rôle, pas de nom de société dans les exemples livrés).

### Phase 2 — Glossaire et définitions (35 min)

- **BA** : saisit les mots au fil de l'eau dans le glossaire **[à créer]** (Entrée = un terme). Pour chaque terme : définition en une phrase, synonymes, exemple, « pas à confondre avec ». Statut : *entendu* → *défini* → *validé par le groupe*.
- **Participants** : proposent et corrigent les définitions à voix haute ; le BA lit la définition projetée et demande « tout le monde est d'accord ? ». Un désaccord devient un point ouvert.
- **Réutilisé** : l'amorçage L25 peut préremplir le glossaire avant l'atelier (termes du cahier des charges avec leur extrait source). La fiche L49 donne le format d'arrivée (définition, source, statut, auteur). Le statut du glossaire se projette sur `vs:term_status` à la promotion : *défini* → `unstable`, *validé* → `testing` ; `stable` reste une décision de l'architecte.
- **Krakie** : repère les doublons probables (accents, pluriels, synonymes : la normalisation existe déjà dans la fusion des propositions L25), propose une définition à partir de la phrase dite, signale les définitions circulaires (« un dossier est un dossier qui… ») ou trop longues. Limite : une définition proposée par Krakie porte un badge « proposée » tant que le groupe ne l'a pas validée.
- **Trace** : chaque terme garde la phrase d'origine, la phase, l'heure, l'auteur de la saisie.

### Phase 3 — Cas d'usage et questions de compétence (35 min)

- **BA** : pour chaque usage du cadrage, fait formuler « la question que vous voudriez poser au système ». Chaque CQ **[à créer, objet persistant]** a : le texte, une réponse d'exemple (comme dans l'ORSD [5]), l'usage auquel elle sert, une priorité provisoire. Stratégie « middle-out » de NeOn : on note d'abord les questions importantes, on les découpe ensuite.
- **Participants** : formulent, donnent des réponses d'exemple réelles (anonymisées), regroupent les CQ par thème (tri de cartes).
- **Réutilisé** : le badge Couvert / Non couvert de L25 (correspondance mots ↔ libellés) s'applique tel quel aux CQ de l'atelier ; une CQ non couverte montre un trou du glossaire. Plus tard (phase 8 et reprise), la CQ se relie à une requête guidée de la bibliothèque (L15).
- **Krakie** : propose des CQ à partir des usages, à la manière d'OntoChat [17] ; découpe une question composée ; extrait les termes nouveaux d'une CQ et propose de les ajouter au glossaire. Limite : les CQ proposées sont marquées comme telles et ne comptent pas dans les critères de succès tant qu'un participant ne les a pas reprises.
- **Trace** : liste des CQ avec leur réponse d'exemple, leur usage, leurs termes.

### Phase 4 — Entités, relations, attributs (40 min)

- **BA** : passe les termes en revue et, pour chacun, répond à une question simple **[à créer]** : « C'est une *chose* que l'on suit (classe), une *caractéristique* d'une chose (attribut), un *lien* entre deux choses (relation), ou une *valeur dans une liste* (énumération) ? ». Les liens se disent en phrases (cartes de concepts [7]) : « un Ordre de réparation **concerne** un Véhicule ». Les mêmes formes que la saisie rapide (`A < B`, `A -concerne-> B`, `A.attribut : type`) sont produites en coulisse.
- **Participants** : valident les phrases projetées ; répondent aux questions de cardinalité posées en langage courant (« un ordre concerne-t-il toujours un seul véhicule ? Peut-il n'en concerner aucun ? »).
- **Réutilisé** : la saisie rapide et ses validations OWL 2 côté serveur (tout ou rien, cycles et incompatibilités refusés) ; l'éditeur graphique et la Carte métier sur le poste du BA ; « Proposer des zones » de la Carte métier pour regrouper les classes en domaines lisibles. Le geste refusé reste un message clair, traduit en métier (« un Véhicule ne peut pas être à la fois une sorte de Pièce et l'inverse »).
- **Krakie** : propose le type de chaque terme (chose, caractéristique, lien, valeur) avec sa raison, suggère l'identifiant métier de chaque chose (« comment le reconnaissez-vous ? un numéro, un code ? », qui deviendra la clé), détecte un rôle déguisé en classe (patron « rôle » du skill `ontology-rapid-design`). Limite connue : les études de génération par LLM trouvent des domaines, portées et inverses erronés et des éléments superflus [18] ; chaque proposition reste une carte à accepter, et le lint W3C passe derrière.
- **Trace** : chaque classe, relation ou attribut créé porte `dcterms:source` = « atelier du <date>, phase 4, terme <x> » et le libellé tel que dit par le métier.

### Phase 5 — Exemples et contre-exemples (25 min)

- **BA** : fait raconter 2 ou 3 cas réels, à la manière de Domain Storytelling [3] (« racontez-moi le dernier dossier difficile »), et les saisit comme exemples rattachés aux termes : « le véhicule AB-123 a eu deux ordres de réparation en mars ». Puis demande les contre-exemples : « qu'est-ce qui *n'est pas* un ordre de réparation ? », « un véhicule peut-il n'avoir aucun propriétaire ? ».
- **Participants** : racontent, corrigent, signalent les exceptions.
- **Réutilisé** : les exemples deviennent des individus du projet, puis des triplets du triplestore local de test (L19) ; les réponses d'exemple des CQ peuvent alors être vérifiées par une requête. Contrainte actuelle : pas d'`add_individual` dans les opérations (CONTRACTS §9) ; la création passe par la mise à jour directe de la Vue liste, ce qui demande un petit ajout (lot L60).
- **Krakie** : propose des contre-exemples plausibles pour tester une définition (« une voiture de prêt est-elle un Véhicule du parc ? ») ; signale un exemple qui contredit une cardinalité déjà notée. Limite : elle invente des cas ; ils sont étiquetés « hypothèse » et ne vont jamais dans les données de test sans accord.
- **Trace** : exemples et contre-exemples liés aux termes et aux CQ, avec le récit d'origine (texte libre, sans donnée personnelle réelle : avertissement à la saisie).

### Phase 6 — Règles et contraintes (25 min)

- **BA** : utilise le trio d'Example Mapping [8] : une règle (« un ordre clôturé a au moins une pièce posée »), ses exemples, ses questions. Chaque règle **[à créer]** est classée en langage courant : *obligatoire* (toujours renseigné), *unique* (identifie), *liste fermée*, *format* (motif d'un code), *plage* (min, max), *calcul ou dépendance* (autre).
- **Participants** : formulent, donnent l'exemple et le cas qui viole la règle.
- **Réutilisé** : les règles des cinq premiers types se traduisent dans ce que l'outil sait déjà produire : cardinalités, `owl:hasKey`, énumérations, et formes SHACL (`sh:pattern`, `sh:minInclusive`…) via l'écran SHACL et l'action « shapes » de l'assistant. Les règles « calcul ou dépendance » restent des points ouverts pour l'architecte. Le lien avec la transposition est direct : ces règles sont celles qui produiront des constats à arbitrer (O09, O10, D13 pour Curiosity) et qu'un client comprend mal ; les avoir en phrase métier alimente le dossier de justification L47.
- **Krakie** : propose la traduction de la règle (« ceci donne : cardinalité min 1 sur *posePièce* ») sur le poste du BA, et l'explique en métier ; refuse de traduire une règle ambiguë et la renvoie en point ouvert. Limite : elle ne doit proposer que des contraintes sûres (consigne déjà présente dans les prompts types du skill `ontology-rapid-design`).
- **Trace** : chaque règle garde sa phrase d'origine ; une fois traduite, la phrase va dans la `skos:editorialNote` de la caractéristique ou de la forme (justification L49).

### Phase 7 — Priorisation (15 min)

- **BA** : fait voter sur les CQ (3 votes par participant, ou MoSCoW : indispensable, utile, plus tard) ; les CQ indispensables définissent le périmètre du premier POC. Les points ouverts reçoivent un propriétaire et une échéance.
- **Participants** : votent, à main levée en salle ou dans le compte rendu partagé à distance.
- **Réutilisé** : les périmètres (guide §5) : « Créer un périmètre depuis les CQ indispensables » **[à créer]** sélectionne les classes et propriétés citées par ces CQ (la fermeture minimale de P-13 irait plus loin). L'analyse, le modèle et les exports portent alors sur ce périmètre.
- **Krakie** : calcule la couverture des CQ indispensables et la liste des termes qui ne servent aucune CQ (anti sur-modélisation du skill `ontology-rapid-design`). Limite : un vote n'est pas une décision technique ; elle ne retire rien.
- **Trace** : priorités, votes, propriétaires des points ouverts.

### Phase 8 — Restitution (20 min)

- **BA** : déroule à l'écran la synthèse : objectif, carte métier, 10 termes clés, CQ indispensables et leur couverture, règles, points ouverts. Il enregistre la version de l'ontologie (L49 propose un numéro ; en général 0.1.0) et produit le compte rendu **[à créer]**.
- **Participants** : valident ou corrigent en direct ; s'engagent sur les points ouverts.
- **Réutilisé** : Carte métier et scénario « atelier » avec notes Markdown, export SVG ou PNG ; enregistrement de version L49 avec note de version ; moteur du dossier de justification L47 (HTML autonome sans script, textes échappés) comme base technique du compte rendu ; journal d'activité L40.
- **Krakie** : rédige le brouillon du compte rendu à partir des objets de la séance, pas de la mémoire de la conversation ; le BA relit avant export. Limite : elle ne résume que ce qui est enregistré.
- **Trace** : compte rendu HTML et Markdown, version 0.1.0 et sa note, export de la carte, liste « à reprendre par l'architecte ».

---

## 4. Sorties de l'atelier et passage au property graph

| Sortie | Forme dans OntoForge | Qui la reprend |
|---|---|---|
| **Première ontologie** | Le projet lui-même : classes, relations, attributs, clés, énumérations, chacun avec `dcterms:source` (atelier, phase, terme) et une fiche L49 partiellement remplie ; version 0.1.0 enregistrée | Architecte : Conformité (profils OWL 2, BP08 à BP16), Analyse & arbitrage |
| **Questions de compétence testables** | Objets CQ **[à créer]** : texte, réponse d'exemple, priorité, termes, couverture ; puis liées à une requête guidée (L15) exécutable sur le triplestore local (L19) avec les exemples de la phase 5 | Architecte et expert requêtage ; elles deviennent les tests de recette du POC |
| **Glossaire** | Objet glossaire **[à créer]**, exportable en Markdown et CSV ; chaque terme indique s'il a été promu (vers quelle IRI) ou non | BA (diffusion client), architecte (libellés et définitions) |
| **Carte métier** | Écran L36b, scénario « atelier », export SVG / PNG | BA (support de restitution), client |
| **Points ouverts à arbitrer** | Liste **[à créer]** : question, origine, propriétaire, échéance, type (métier ou technique) | Experts (métier), architecte (technique : héritage multiple, rôle ou classe, n-aire) |
| **Compte rendu** | HTML autonome et Markdown **[à créer]**, construit sur le même principe que le dossier de justification L47 | BA, client |

**Passage vers l'analyse property graph existante.** Rien de nouveau à inventer : la sortie de l'atelier est un projet OntoForge ordinaire, donc l'architecte enchaîne Conformité → SHACL → Analyse & arbitrage → Modèle cible → Exports comme aujourd'hui. Deux ajouts rendent le relais fluide :
1. **Les phrases métier remontent dans l'arbitrage** : quand un constat porte sur un élément né de l'atelier (par exemple O09 sur « un ordre concerne toujours un seul véhicule »), l'écran d'arbitrage affiche la phrase d'origine et la règle de la phase 6. La raison L47 peut la reprendre en un clic.
2. **Le dossier de justification cite l'atelier** : section « D'où vient ce modèle » (date, participants par rôle, CQ couvertes, points ouverts restants).

Le choix de cible (Curiosity ou Neo4j) n'intervient pas pendant l'atelier (question Q4 à Jerem, section 8).

---

## 5. Modes, durée, rôles

### En salle (mode de référence)

- **Deux écrans** : le *poste du BA* (OntoForge complet, Krakie, file des propositions) et l'*écran projeté* **[à créer]**, une vue en lecture seule en vocabulaire métier : phase en cours et minuteur, la définition ou la question en cours en grand, la carte métier, les points ouverts. Aucune IRI, aucun terme OWL, aucun panneau Krakie.
- **Animateur et scribe** : idéalement deux personnes. L'animateur (le BA) conduit, reformule, fait valider ; le scribe saisit (glossaire, CQ, exemples, règles) sur un second poste. Le scribe peut être l'architecte, ce qui lui fait gagner la reprise. Avec la collaboration actuelle (sondage 20 s, conflit 409 sans fusion), **un seul compte écrit à la fois** : l'animateur ne fait que piloter la projection et les phases. Un BA seul peut faire les deux rôles, avec une saisie plus lente (prévoir +20 % de temps).
- **Durée type** : 3 h 30 avec une pause (15 + 35 + 35 + 40 + 25 + 25 + 15 + 20 = 210 min, pause de 15 min en plus) ; 4 à 8 experts. Au-delà de 8, faire deux ateliers par domaine.

### À distance

- Visioconférence avec partage de l'écran projeté (aucune fonction nouvelle) ; le minuteur et la phase en cours sont visibles.
- Découper en **deux séances de 2 h** (phases 1 à 4, puis 5 à 8) avec une relecture asynchrone entre les deux : à distance, l'attention baisse plus vite.
- Les experts qui ont un compte *lecteur* (L40) peuvent suivre en direct le projet ; le bandeau « a modifié le projet » demande aujourd'hui un rechargement manuel : la vue projetée doit se rafraîchir seule (lot L57).

### Préparation (asynchrone, BA, 30 à 60 min)

- Créer le projet (vide), remplir la fiche de cadrage, inviter les participants (rôle lecteur).
- Amorcer depuis les documents du client (L25) et, s'il existe une base, importer le schéma (L48) : le glossaire et les CQ arrivent préremplis avec leur extrait source, le BA les trie en « à discuter » ou « écarté ». Rappel : avec un fournisseur hébergé, l'avertissement de confidentialité s'applique déjà.
- Choisir le déroulé (complet, ou court de 2 h : phases 1, 2, 3, 4, 8).

### Suite (asynchrone)

- Les experts relisent le glossaire et les CQ et répondent aux points ouverts qui leur sont attribués. Aujourd'hui un lecteur ne peut ni commenter ni voter (pas de commentaires, idée P-18) : c'est l'objet du lot L61.
- L'architecte reprend : fiches L49 (traductions en anglais, auteurs, statuts), choix techniques en points ouverts, puis l'analyse property graph.

---

## 6. Maquettes basse fidélité

### Écran A — Poste du BA, conduite d'atelier (phase 2, glossaire)

```
┌ OntoForge ▸ Projet « Maintenance parc » ▸ Atelier du 03/12 ─────────────────── [Projeter ⧉] [Krakie ⌘K] ┐
│ Phases : 1 Cadrage ✓ │ 2 GLOSSAIRE ● 18:40 restantes │ 3 CQ │ 4 Entités │ 5 Exemples │ 6 Règles │ 7 │ 8     │
├──────────────────────────────────────────────┬─────────────────────────────────────────────────────────────┤
│ Glossaire (23)     [filtrer…]   + Terme ⏎     │ Terme : Ordre de réparation        statut : défini ▾        │
│ ● Ordre de réparation      défini           │ Définition : Demande d'intervention sur un véhicule,         │
│ ● Véhicule                 validé ✓         │   ouverte à l'atelier et clôturée quand…                    │
│ ○ Bon de travaux  ≈ Ordre de réparation ?   │ Synonymes : bon de travaux (à confirmer)                    │
│ ● Pièce                    défini           │ Pas à confondre avec : Devis                                │
│ ○ Immobilisation           entendu          │ Exemple : « l'ordre 2026-114 sur le véhicule AB-123 »       │
│ …                                             │ Dit par : responsable atelier, 10:22, phase 2               │
│                                               │ [ Valider avec le groupe ]  [ → Point ouvert ]               │
├──────────────────────────────────────────────┴─────────────────────────────────────────────────────────────┤
│ Krakie (propositions, rien n'est appliqué) :                                                               │
│  ▸ « Bon de travaux » ressemble à « Ordre de réparation » : fusionner en synonyme ?   [Appliquer] [Ignorer] │
│  ▸ Définition circulaire pour « Immobilisation » : reformuler ?                       [Voir]               │
├────────────────────────────────────────────────────────────────────────────────────────────────────────────┤
│ Points ouverts (3) : « Un devis accepté devient-il un ordre ? » → resp. atelier · « Immobilisation… » →  │
└────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

### Écran B — Vue projetée aux participants (phase 4, en vocabulaire métier)

```
┌───────────────────────────────────────────────────────────────────────────────────────┐
│  Atelier « Maintenance parc »            Phase 4 sur 8 : les choses et leurs liens   │
│                                                              ⏱ 22 min                 │
│                                                                                       │
│      ┌──────────────┐     concerne (toujours 1)      ┌──────────┐                     │
│      │ Ordre de     │ ─────────────────────────────▶ │ Véhicule │                     │
│      │ réparation   │                                └────┬─────┘                     │
│      └──────┬───────┘                                     │ appartient à              │
│             │ utilise (0 ou plusieurs)                    ▼                           │
│        ┌────▼───┐                                  ┌─────────────┐                    │
│        │ Pièce  │                                  │ Propriétaire│                    │
│        └────────┘                                  └─────────────┘                    │
│                                                                                       │
│  En discussion : « Un ordre de réparation concerne-t-il toujours un seul véhicule ? » │
│  Points ouverts : 3                                                                   │
└───────────────────────────────────────────────────────────────────────────────────────┘
   (aucune IRI, aucun terme OWL ; la carte est celle de la Carte métier, zones comprises)
```

### Écran C — Questions de compétence et couverture (phases 3 et 7)

```
┌ Questions de compétence (9) ─────────────────────────── trier : priorité ▾  [+ Question] ┐
│ Prio │ Question                                         │ Réponse d'exemple   │ Couv. │ Votes │
│ ★★★  │ Quels véhicules ont plus de 2 ordres ce mois ?   │ AB-123, CD-456      │  ✓    │ ●●●●● │
│ ★★★  │ Quelles pièces ont été posées sur le véhicule X ?│ filtre, plaquettes  │  ✓    │ ●●●●  │
│ ★★   │ Qui a validé la clôture d'un ordre ?             │ le chef d'atelier   │  ✕ ⚠  │ ●●    │
│      │   ↳ termes non trouvés : « validation », « clôture » → [ajouter au glossaire]        │
│ ★    │ Quel est le coût d'immobilisation d'un véhicule ?│ (inconnue)          │  ✕    │ ●     │
├──────────────────────────────────────────────────────────────────────────────────────────┤
│ Couverture des indispensables : 2 / 3 · Termes ne servant à aucune question : 4 [voir]    │
│ [ Créer le périmètre du POC depuis les ★★★ ]   [ Lier à une requête guidée ]              │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

### Écran D — Restitution et passage à l'architecte (phase 8)

```
┌ Restitution de l'atelier du 03/12 ──────────────────────────────────────────────────────┐
│ ✓ Objectif : « Suivre les interventions du parc pour planifier les immobilisations »     │
│ ✓ 23 termes (17 validés, 4 définis, 2 entendus)    ✓ 9 questions (3 indispensables)       │
│ ✓ 11 choses, 14 liens, 22 caractéristiques         ✓ 6 règles (4 traduites, 2 ouvertes)   │
│ ⚠ 5 points ouverts : 3 métier (avec propriétaire), 2 techniques (pour l'architecte)       │
│                                                                                          │
│ Version proposée : 0.1.0 (mineure : ajouts)  [ Enregistrer la version ]                  │
│ [ Compte rendu HTML ] [ Markdown ] [ Exporter la carte (SVG) ]                            │
│                                                                                          │
│ Pour l'architecte :  [ Ouvrir Conformité ]  [ Ouvrir Analyse & arbitrage ▸ cible ? ]      │
│   Fiches à compléter : 11 (anglais, auteur, statut) · Choix techniques : 2                │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 7. Périmètre, risques, succès, lots

### MVP (premier atelier réel possible)

- Objet **séance d'atelier** dans le projet : fiche de cadrage, phases, minuteur, participants par rôle (sans données personnelles au-delà du prénom et du rôle).
- **Glossaire** (termes, définitions, synonymes, statut, origine) et **promotion** d'un terme en classe, attribut, relation ou valeur, via les opérations validées existantes.
- **Questions de compétence persistantes** avec réponse d'exemple, priorité et couverture (logique L25 réutilisée).
- **Points ouverts** avec propriétaire.
- **Vue projetée** en lecture seule, sans vocabulaire OWL, rafraîchie seule.
- **Compte rendu** HTML et Markdown ; version enregistrée (L49) ; `dcterms:source` posé à la promotion.
- Fonctionne avec `mock` : Krakie atelier limitée à des intentions déterministes (« ajoute le terme… », « … est un synonyme de … », « question : … », « point ouvert : … »).
- Un seul scribe à la fois.

### Plus tard

- Exemples et contre-exemples en individus et tests des CQ sur le triplestore local (avec `add_individual` dans les opérations).
- Règles en langage courant traduites en shapes SHACL proposées.
- Suite asynchrone : commentaires et votes des lecteurs (rejoint P-18).
- Phrases métier visibles dans l'arbitrage et section « D'où vient ce modèle » du dossier L47.
- Plusieurs scribes simultanés (rejoint P-26, effort L).
- Gabarits d'atelier par secteur (rejoint P-30).
- Import d'un tableau Miro ou d'un export CSV de post-it (à revérifier : formats d'export disponibles).

### Risques

| Risque | Effet | Parade proposée |
|---|---|---|
| **Qualité des définitions** | Définitions vagues ou circulaires, adoptées « pour avancer » | Statut entendu → défini → validé ; contrôle déterministe de circularité et de longueur ; score de fiche L49 visible par l'architecte ; aucune promotion en `stable` pendant l'atelier |
| **Dérive de l'IA** | Krakie invente des termes, des CQ, des cardinalités ; le groupe valide par politesse. Les études trouvent éléments superflus et domaines, portées, inverses erronés [18] | Badge « proposée par Krakie » jusqu'à reprise humaine ; Krakie seulement sur le poste du BA ; critères de succès qui ne comptent pas les propositions non reprises ; lint W3C et validations OWL 2 côté serveur derrière chaque acceptation |
| **Données sensibles du client** | Exemples réels (immatriculations, noms, montants) et documents envoyés à un fournisseur hébergé | Mode sans LLM complet ; avertissement de confidentialité L25 étendu à la séance (une confirmation par séance et par fournisseur) ; avertissement à la saisie d'un exemple ; exemples exclus des exports par défaut ; Ollama local recommandé dans le guide de l'animateur ; revue `secu` obligatoire (matrice TEAM : entrées utilisateur et assistant LLM) |
| **Multi-utilisateur** | Deux personnes saisissent en même temps : conflits 409, perte de rythme | MVP à un seul scribe, affiché clairement ; la vue projetée est en lecture ; temps réel seulement si Jerem le demande (Q1) |
| **BA perdu dans l'outil** | L'outil complet reste visible sur son poste | Mode atelier qui masque le menu des quatre étapes pendant la séance ; visite guidée dédiée (le mécanisme de visite existe) |
| **Sur-modélisation** | Le groupe veut tout modéliser | Règle « chaque terme promu sert une CQ » affichée en phase 7 ; périmètre POC depuis les CQ indispensables |

### Critères de succès mesurables

1. Un BA non ontologue mène l'atelier de référence (exemple générique de maintenance de parc, 3 h 30, recette jouée avec des agents en rôle d'experts) **sans ouvrir un écran hors du mode atelier** et sans aide.
2. En fin d'atelier : au moins **20 termes** dont 70 % validés, au moins **8 CQ** avec réponse d'exemple, **100 % des points ouverts avec propriétaire**.
3. **Couverture d'au moins 80 %** des CQ indispensables par le modèle produit.
4. **100 % des éléments** du modèle nés de l'atelier ont `dcterms:source` renseigné ; **0 élément** appliqué sans clic humain (vérifiable dans le journal).
5. **Zéro IRI et zéro terme OWL** sur la vue projetée (vérifié par la recette Playwright).
6. Compte rendu exporté **en moins de 2 minutes** après la fin de la phase 8.
7. Reprise par l'architecte : de la fin d'atelier à la première analyse property graph sans erreur de conformité OWL 2 DL en **moins d'une heure** sur l'exemple de référence.
8. Tout le parcours fonctionne avec le fournisseur `mock`.

### Découpage en lots proposé

| Lot | Contenu | Pilote | Relecteurs (matrice TEAM) | Effort |
|---|---|---|---|---|
| **L56** Atelier : modèle et API | Objets séance, glossaire, CQ, points ouverts, règles (texte) dans `Project` (rétrocompatible, décision tracée car contrat) ; promotion terme → opérations ; `dcterms:source` ; couverture CQ | lead (+ devback) | w3c (traduction vers OWL), query (CQ), secu (entrées utilisateur), devback ; doc | M |
| **L57** Écrans atelier | Poste du BA (phases, minuteur, glossaire, CQ, points ouverts), vue projetée en lecture seule auto-rafraîchie, mode atelier qui simplifie le menu | lead / devfront | scout (UX), mobile, secu (CSP), devfront ; doc, humain | M-L |
| **L58** Krakie en atelier | Intentions déterministes (sans LLM), prompt `[TASK:workshop]`, doublons et circularités, propositions de type de terme, de CQ et de contre-exemples, badge « proposée », confirmation de confidentialité par séance | lead | secu (assistant LLM), w3c, scout ; doc | M |
| **L59** Restitution et relais | Compte rendu HTML et Markdown (moteur du dossier L47), version L49, export carte, liste « pour l'architecte », périmètre depuis les CQ indispensables | lead | curiosity, neo4j (relais vers l'analyse), w3c ; doc, humain | S-M |
| **L60** Exemples et tests | `add_individual` dans les opérations (contrat), exemples → triplestore local, CQ → requête guidée exécutée, règles → shapes proposées | query (+ shacl) | w3c, shacl, secu ; doc | M |
| **L61** Suite asynchrone | Commentaires et votes des lecteurs sur termes, CQ et points ouverts (rejoint P-18) | lead | scout, secu, mobile ; doc | M |
| **Guide de l'animateur** | Section du guide utilisateur et skill `skills/conduite-atelier-metier/SKILL.md` (méthode, déroulé, questions types, pièges), maintenu par `scout` | doc (+ scout) | humain | S, en parallèle de L59 |

L56 → L57 → L59 forment le MVP ; L58 peut avancer en parallèle de L57 ; L60 et L61 viennent après un premier atelier réel.

---

## 8. Questions à Jerem

Celles qui changent le design ; en attendant, l'hypothèse retenue est entre crochets.

1. **Qui tient le clavier ?** Un seul scribe (le BA ou l'architecte), ou plusieurs personnes qui saisissent en même temps ? Plusieurs scribes imposent une collaboration en temps réel (effort L) ; un seul garde l'existant. [Un seul scribe.]
2. **Les experts métier ont-ils un compte OntoForge ?** Comptes lecteurs (L40), ou seulement l'écran projeté et le compte rendu ? La suite asynchrone (L61) et un éventuel lien de lecture sans compte en dépendent, avec leurs conséquences de sécurité. [Écran projeté et compte rendu ; comptes lecteurs en option.]
3. **Quel LLM chez le client ?** Fournisseur hébergé autorisé, Ollama local, ou sans LLM par défaut ? Cela fixe ce que Krakie peut faire en séance et la place de l'avertissement de confidentialité. [Sans LLM par défaut, Ollama local recommandé.]
4. **Cible connue pendant l'atelier ?** L'atelier reste-t-il neutre (ni Curiosity ni Neo4j) jusqu'à la reprise, ou faut-il montrer en direct les conséquences (« ceci deviendra une validation qui bloque le chargement ») ? [Neutre ; la cible arrive à la reprise.]
5. **Langue du glossaire.** Français seul pendant l'atelier, l'architecte traduit ensuite (la fiche L49 attend fr et en), ou bilingue dès la séance ? [Français seul, traduction à la reprise.]
6. **Le compte rendu.** Document séparé remis au client, ou chapitre du dossier de justification L47 ? Faut-il un format Word ou un modèle à la charte de l'ESN ? [Document séparé HTML et Markdown, réutilisable dans le dossier.]

---

## 9. Sources

1. Wikipedia, « Event storming » — https://en.wikipedia.org/wiki/Event_storming
2. DDD Crew, « EventStorming glossary & cheat sheet » — https://www.github.com/ddd-crew/eventstorming-glossary-cheat-sheet
3. Open Practice Library, « Domain Storytelling » — https://openpracticelibrary.com/practice/domain-storytelling
4. S. Hofer, H. Schwentner, *Domain Storytelling*, Addison-Wesley, 2021 (sommaire) — https://www.oreilly.com/library/view/domain-storytelling-a/9780137458974/
5. M. C. Suárez-Figueroa, A. Gómez-Pérez, B. Villazón-Terrazas, « How to Write and Use the Ontology Requirements Specification Document », OTM 2009 (méthodologie NeOn) — https://core.ac.uk/download/148655766.pdf
6. Blázquez, Fernández-López, García-Pinar, Gómez-Pérez, « Building Ontologies at the Knowledge Level using the Ontology Design Environment », KAW 98 (METHONTOLOGY) — https://ksi.cpsc.ucalgary.ca/KAW/KAW98/blazquez/
7. Wikipedia, « CmapTools » (IHMC) — https://en.wikipedia.org/wiki/CmapTools
8. Automation Panda, « BDD 101: Example Mapping » (méthode de M. Wynne) — https://automationpanda.com/2018/02/27/bdd-example-mapping/
9. Interaction Design Foundation, « The 5 Stages in the Design Thinking Process » — https://ixdf.org/literature/article/5-stages-in-the-design-thinking-process
10. Miro, « How to use AI to design and run more impactful workshops » — https://website-public.svc.miro.com/ai/ai-workshop/
11. M. Horridge et al., « WebProtégé 3.0 », ISWC 2018 Posters & Demos — https://ceur-ws.org/Vol-2180/paper-26.pdf
12. TopQuadrant, « EDG Business Glossaries » (doc 8.4) — https://docs.topquadrant.com/8.4/quick_start_guides/edg_business_glossaries/index.html
13. metaphacts, « metaphactory 4.0 Introduces Visual Ontology Modeling for Domain Experts and Business Users » — https://metaphactory.com/metaphactory-4-0
14. Hackolade, « Conceptual modeling with Polyglot » — https://hackolade.com/help/ConceptualmodelingwithPolyglot.html
15. Hackolade, « Glossaries of business terms » — https://hackolade.com/help/Glossariesofbusinessterms.html
16. J. Sequeda, annonce de Gra.fo, liste semantic-web du W3C, oct. 2018 — https://lists.w3.org/Archives/Public/semantic-web/2018Oct/0087.html
17. « Improving Ontology Requirements Engineering with OntoChat and Participatory Prompting », arXiv 2408.15256 — https://arxiv.org/html/2408.15256v3
18. « Ontology Generation using Large Language Models » (Ontogenia, Memoryless CQbyCQ), arXiv 2503.05388 — https://arxiv.org/html/2503.05388v1

## Réponses de Jerem (28/11) {#reponses-jerem}

- Saisie : un seul scribe pendant la séance (hypothèse confirmée).
- Assistant IA : au choix du BA, réglé par projet ; aucun fournisseur imposé par défaut, l'atelier doit rester utilisable sans IA (`mock`).
- Cible : atelier neutre ; Curiosity ou Neo4j est choisi à la reprise par l'architecte.
- Compte rendu (précisé le 28/11) : document Word au format OntoForge, avec un gabarit OntoForge par défaut. L'utilisateur peut le personnaliser (par exemple son logo) en gardant la structure et la mise en forme ; un logo ou une charte d'entreprise est chargé à l'exécution et n'est jamais versionné dans le dépôt.
- Formats du compte rendu (28/11) : Word, PDF et Google Docs (D-L55-03).
- Encore ouvertes (hypothèses gardées) : comptes lecteurs des experts métier (écran projeté et compte rendu, comptes en option) ; glossaire en français seul.

## Réalisé en L56 (29/11) {#realise-l56}

Le lot L56 (modèle et API, sans écran) est livré sur la branche `lot/L56-atelier-api`. Contrat : `docs/CONTRACTS.md` §21 ; décision D-L56-01 ; manuel : `docs/dev/19-atelier-metier.md`.

Fait en L56 :
- séances, glossaire, questions de compétence, points ouverts et règles en texte libre dans le projet, avec l'origine de chaque élément ;
- promotion d'un terme en classe, attribut, relation, valeur d'énumération ou lien, par les opérations validées, avec `dcterms:source` ;
- couverture des questions par le modèle courant (règle L25, plus un niveau `full`, `partial` ou `none`) ;
- un seul scribe, avec refus 409 clair pour les autres saisies ;
- flux d'événements en direct (Server-Sent Events, repli en sondage), minuteur de phase tenu par le serveur ;
- file de contributions des participants (propositions, votes +1, réactions), jamais écrite dans le modèle, derrière le partage existant (comptes lecteurs).

Reste à faire :
- L58 : Krakie en atelier ;
- L59 : compte rendu Word au format OntoForge ; L60 : exemples et individus ; L61 : commentaires asynchrones ;
- les règles en texte libre ne sont pas encore traduites en SHACL ;
- accès participant sans compte (lien d'invitation, jeton de séance) : conçu et validé sur conception par `secu` sous dix conditions, non codé, lot à venir ; question Q2 à Jerem encore ouverte ;
- à confirmer par une recette sur la démo : le passage du flux sans retard à travers le frontal de Cloud Run.

## Réalisé en L57 (29/11) {#realise-l57}

Le lot L57 (écrans) est livré sur la branche `lot/L57-maquettes`. Maquettes : `docs/explorations/atelier-metier/maquettes/` ; décisions D-L57-01, D-L57-02 et D-L57-04 ; contrat : `docs/CONTRACTS.md` §21 ; manuel : `docs/dev/19-atelier-metier.md` (section « Écrans ») ; guide : « Conduire un atelier métier ».

Fait en L57 :
- poste du BA : huit phases, minuteur serveur, prise de la saisie, glossaire, fiche du terme, promotion avec libellés « métier (technique) », couverture des questions, points ouverts, règles, file des propositions ;
- consignes par phase et un panneau par phase (cadrage, exemples et contre-exemples, règles rattachées, priorités) ;
- vue projetée : vocabulaire métier seul, carte qui se construit, votes anonymes (totaux), propositions en attente marquées « en attente », bandeau d'événements ;
- vue participant sur PC portable avec un compte lecteur : réagir, voter +1, proposer, suivre ses propositions ;
- prénoms des votants visibles du scribe seulement ; totaux de réactions réservés au scribe, sauf si le BA active « Réactions pour tous » (D-L57-04) ;
- restitution à l'écran, export désactivé jusqu'à L59 ;
- direct : EventSource, repli en sondage, reprise du chargement, données périmées signalées ;
- Krakie sur le poste du BA : indices déterministes, interrupteur local au navigateur.

Reste à faire :
- L58 : Krakie collègue virtuelle de l'atelier (D-L57-02) : propositions signées par le serveur, réglage « IA » par projet, modèle de langue ; tableau blanc à post-it ;
- L59 : compte rendu Word, PDF et Google Docs (bouton désactivé en L57) ;
- L60 : exemples et individus (`add_individual`) ; L61 : commentaires asynchrones ;
- accès participant sans compte (lien d'invitation) : conçu, non codé, question Q2 à Jerem ouverte ;
- les règles en texte libre ne sont pas encore traduites en SHACL ;
- à vérifier en démo : flux sans retard derrière Cloud Run, et les 6 connexions par origine en HTTP/1.1 ;
- téléphone : vue empilée seulement, non visé.


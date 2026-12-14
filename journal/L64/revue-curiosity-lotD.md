# Revue Curiosity, lot L64d (reference_nodes D08/D04, D14) et lot L64 A (noms ASCII, N02/N03)

Relecteur : curiosity. Base : main (20c191d). Lecture seule du code ; vérifications par génération (`analyze` + `targets.curiosity.generate`) et par la doc officielle (pages `data-connector/schemas`, `workspace-api/schema-reference`, `search-configuration/filters-facets`, consultées le 14/12).

verdict: OK avec réserves (aucun bloquant de génération ; 1 point à traiter avant d'activer `ascii_names` sur un espace alimenté)

## Constats priorisés

### 1. Activation de `ascii_names` sur un espace déjà alimenté — gravité MOYENNE (données dupliquées)
- Doc : « Renaming is the same as remove + add; old data keeps the old property name until you migrate it explicitly » (section Schema evolution). Ce passage porte sur les **propriétés**. La doc ne dit rien du renommage d'un **type de nœud** ni d'une arête, ni de leur suppression. `CreateNodeSchemaAsync<T>` a `overwrite: false` par défaut (les propriétés en trop de l'espace restent).
- Conséquence probable (inférence, À VÉRIFIER sur instance) : un type `Équipement` devenu `Equipement` est un nouveau type ; les anciens nœuds restent sous l'ancien nom, les nouveaux s'ajoutent (doublons, facettes et recherche dédoublées, arêtes anciennes non migrées). Idem pour les propriétés renommées (`Étage` -> `Etage`) : anciennes valeurs orphelines.
- Correction proposée :
  - N03 : texte d'avertissement explicite « ne pas activer sur un espace alimenté sans plan de migration » ; la case d'activation doit demander confirmation et lister types, propriétés, arêtes touchés (pas seulement les types).
  - Alternative sans migration : la doc confirme `[Node(Name = "...")]` et `[Property(Name = "...")]` (« Name overrides the class name / property name »). Le générateur peut donc garder l'ancien nom persisté en attribut `Name` et n'ASCII-iser que l'identifiant C#. Pour les arêtes, la valeur de la constante (`const string X = "AncienNom"`) reste libre. Piste à proposer à Jerem comme 2e option de N03 (« identifiants ASCII, noms persistés inchangés »).
- À VÉRIFIER : comportement exact pour type et arête (renommage, suppression d'un type vide, Settings -> Schema) ; que `Name` accepte des caractères non ASCII.

### 2. Justification « noms persistants / ASCII » — gravité INFO
- La doc ne donne aucune règle de caractères pour les noms de types, propriétés ou arêtes (ni interdiction, ni autorisation du non-ASCII). L'ASCII est donc un choix de lisibilité et de sûreté C#/Cypher, pas une contrainte plateforme prouvée. Ne pas l'écrire dans la doc ou le guide comme une exigence Curiosity.
- Correction : reformuler D-L64-01 / guide en « choix OntoForge ; aucune règle de nommage documentée par Curiosity ».
- À VÉRIFIER : acceptation de noms non ASCII par l'instance (utile pour dire si N03 est « recommandé » ou seulement « confort »).

### 3. Facette liée en C# — gravité INFO (lève le « À VÉRIFIER » du contrat L64d)
- Doc (filters-facets) : les facettes de propriété (texte `string`/`Language`, `bool`, temps, numérique) et les facettes liées (« Related Facets », par arête vers un nœud normalisé, chaque type de nœud marqué Enabled) se configurent dans l'espace : Manage -> Search -> Facets. En code, seule la requête de recherche accepte `RelatedFacets` (dictionnaire de `RelatedFacet` avec `TargetType` et `TargetKey`). La page schéma ne liste que `[Node]`, `[Key]`, `[Property]`, `[Timestamp]` : **aucun attribut de facette dans le schéma C#**.
- Conséquence : le générateur n'a rien à déclarer en C# ; ce qu'il doit faire, c'est dire à l'humain d'activer le type de référence dans Related Facets. Le texte README ligne ~1092 dit déjà « facettes à configurer dans Manage -> Search » ; ajouter pour les types de référence : « Manage -> Search -> Facets -> Related Facets : activer `<Type>` ».
- Appui à D-L64-04 : une propriété texte donne déjà une facette de propriété (une valeur par valeur distincte, adaptée aux petits ensembles type statut). `reference_nodes` jamais par défaut est cohérent avec la doc. Il apporte la facette liée (et les renommages de valeur en un point), pas une facette qui n'existerait pas sinon.
- À VÉRIFIER : l'API C# de déclaration de facette liée côté admin (non documentée dans les pages lues) ; la phrase du contrat L64d peut passer de « À VÉRIFIER » à « configuration dans l'espace, pas en C# (doc facets) », en gardant l'API admin en À VÉRIFIER.

### 4. Données de l'ETL pour les valeurs ouvertes (D04) — gravité FAIBLE à MOYENNE
- `LinkAll` (Connector.cs) ne crée aucun nœud : un lien vers `Status|<v>` sans nœud donne seulement un `Warning` « extrémité inconnue » et le lien est sauté. Avec une liste fermée (D08), le préchargement garantit les nœuds ; avec D04 (valeurs ouvertes), `Status` n'est alimenté que par `data/Status.json` fourni par l'utilisateur.
- Correction : (a) dans le README généré et le rapport de l'option D04, indiquer le contrat de données : `data/Status.json` (une ligne par valeur distincte) + `data/links/HasStatus__Item__Status.json` ; (b) option : promouvoir en `Violation` (ou compteur dédié) l'extrémité inconnue vers un type de référence plutôt qu'un `Warning`, pour ne pas perdre la valeur en silence.
- À VÉRIFIER : retour d'`AddOrUpdate` (déjà marqué dans le code) ; non bloquant.

### 5. Types et noms générés — gravité INFO / FAIBLE
Vérifié par génération (aucun compilateur .NET dans l'environnement : rien compilé) :
- `hasStatus` -> type `Status`, clé `[Key] public string Value`, arêtes `HasStatus` / `StatusOf`, `0..1` si fonctionnelle. Conforme à la doc : un nom, sans propriété, paire aller/retour via `Link(a, b, aller, retour)`.
- `Value` n'est pas réservé (réservés : Type, UID, Key, Timestamp, Edges, EdgeCount ; arêtes : Type, To, ToType, UID, Timestamp). Clé `string` exactement une : conforme.
- Cas limites testés : `hasValue` -> classe `Value` avec clé renommée `ValueValue` (pas de CS0542, bien géré, mais la clé n'est alors plus `Value` : documenter) ; `hasEdges` -> type `Edges`, classe C# `EdgesNode` (GENERATED_CLASSES, géré) ; `hasÉtat` -> `Etat` / `HasEtat` / `EtatOf`. Ces trois cas sont corrects.
- Réserve : `hasKey` -> classe `Key` utilisée avec l'attribut `[Key]` (idem `hasNode`, `hasProperty`, `hasTimestamp` -> classes `Node`, `Property`, `Timestamp`). Risque d'ambiguïté de résolution d'attribut en C# non confirmé, À VÉRIFIER (compilation). `Node` est déjà dans GENERATED_CLASSES ; ajouter `Key`, `Property`, `Timestamp` à `GENERATED_CLASSES` serait la correction simple et sans risque (suffixe `Node`).
- Clé texte pour D04 sur des valeurs numériques ou dates : la valeur devient une chaîne ; perte de tri et d'intervalles numériques (la facette numérique n'existe plus). À signaler dans la note du choix D04 (le guide le dit déjà pour les facettes ? à vérifier côté doc).

### 6. Préchargement par `AddOrUpdate` — gravité FAIBLE
- `AddOrUpdate` est l'upsert documenté (S3) ; les valeurs de la liste fermée sont écrites avant la lecture de `data/<Type>.json`, puis `CommitPendingAsync` unique : cohérent. Idempotent (clé identique). Échappement `it's` correct (`cs_string`).
- Limite : `ValidateStatus` contrôle `enum` sur les valeurs lues du JSON, pas sur les liens ; une valeur hors liste dans un lien est vue comme extrémité inconnue (Warning) : voir point 4.
- À VÉRIFIER (déjà marqué) : type de retour d'`AddOrUpdate`.

## Autres limites déjà connues, acceptées
- `sh:in` seul sans liste fermée, restrictions D13 non reportées, libellés multilingues : hors lot, cohérent avec la doc (aucune cardinalité plateforme).
- D14 (constat d'information) : aucun impact Curiosity.

## Bloquants
Aucun.

## Non-bloquants (à traiter par devback)
1. N03 : avertissement + liste complète (types, propriétés, arêtes) + option « identifiants ASCII, noms persistés inchangés » via `Name =` (point 1).
2. Reformuler la justification ASCII (point 2).
3. README généré : activer le type de référence dans Related Facets (point 3) ; mettre à jour le contrat L64d.
4. Contrat de données D04 et gravité de l'extrémité inconnue vers un type de référence (point 4).
5. Ajouter `Key`, `Property`, `Timestamp` à `GENERATED_CLASSES` (point 5).

## Reste À VÉRIFIER (instance)
- Renommage ou suppression d'un type de nœud / d'une arête dans un espace alimenté.
- Noms non ASCII acceptés ou non ; `Name =` avec ces noms.
- API de déclaration d'une facette liée hors UI.
- Compilation de classes nommées `Key`, `Property`, `Timestamp`.

skill: dans `skills/curiosity-schema-design/SKILL.md` : (1) ligne « Recherche » : facettes liées = Manage -> Search -> Facets -> Related Facets, pas d'attribut C# ; facettes de propriété texte/bool/temps/numérique ; (2) renommage : « Name » override sur `[Node]`/`[Property]` ; renommage de propriété = remove + add, données anciennes conservées ; type/arête non documenté, À VÉRIFIER ; (3) aucune règle de nommage documentée (ASCII = choix OntoForge) ; (4) ajouter Key/Property/Timestamp aux noms de classes à éviter. (Skill non modifié dans cette relecture, lecture seule.)

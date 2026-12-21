# L83 : défauts et écarts relevés (devfront, 20/12)

Aucun code applicatif d'OntoForge modifié dans ce lot. Relevés pendant l'écriture du composant :

| # | Où | Constat | Suite proposée |
|---|---|---|---|
| 1 | `frontend/src/screens/queries/Builder.tsx` (`varFor(c.label, …)`) | la variable racine de la phrase guidée vient du libellé : en français, « Modèle de véhicule » donne `?modledevhicule` (accents retirés par `varFor`) ; le composant prend le nom local de l'IRI (`?vehicleModel`) | cosmétique ; à aligner si l'écran migre (D-L83-01) |
| 2 | `qgi/package-lock.json` (esbuild 0.21.5) | `npm audit` signale GHSA-67mh-4wv8-2f99 (serveur de développement d'esbuild) ; le lot n'utilise pas `esbuild --serve`, la démo a son propre serveur | sans effet ici ; monter esbuild avec le front et le cœur dans un lot outillage |
| 3 | `qgi/packages/core/src/index.ts` | le type `IndividualSet` n'est pas exporté par le cœur ; le composant le déduit de `Vocabulary.withIndividuals` | exporter le type au prochain lot du cœur (changement sans effet sur les 277 tests) |
| 4 | `qgi/contracts/config.schema.json` | `library`, `assistant`, `host_outputs`, `providers.translator` / `assistant` sont acceptés mais pas encore consommés par le composant | documenté (README du paquet, « Pièges et limites ») ; à brancher avec les adaptateurs correspondants |
| 5 | `qgi/packages/ui/src/ui/Predefined.tsx` | défaut du composant trouvé en relecture : un paramètre `xsd:dateTime` passait par `datetime-local` (« 2025-01-01T10:00 », sans secondes), refusé par la liaison du cœur (« date ISO attendue ») ; la valeur par défaut `2025-01-01` ne s'y affichait pas | corrigé dans le lot : champ `date` (le cœur accepte une date seule pour `xsd:dateTime`) ; vérifié sur `repair_orders_since` ; un horaire précis reste à proposer (À VÉRIFIER avec Jerem si utile) |

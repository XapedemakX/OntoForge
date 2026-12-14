# L65 : défauts relevés (hors périmètre, non corrigés)

| Fichier | Constat | Gravité |
|---|---|---|
| `frontend/src/assistant-global/AssistantDock.tsx` (bouton `ag-fab`) | À 1440×900 sur l'écran Requêtes, la section Bibliothèque (`.qlib`) intercepte le clic sur le bouton flottant de Krakie ; Ctrl+K fonctionne. Observé par la recette L65, présent avant le lot (À CONFIRMER sur `main`). | mineure |
| `frontend/src/screens/queries/NlBox.tsx` | Plus importé depuis L65 (remplacé par `SearchBar`, dont le bouton « Demander à l'assistant » appelle la même route `/query/nl`). Le lien « associer un terme non reconnu à une relation » de l'ancienne boîte n'est pas repris. Fichier à supprimer ou à réutiliser. | mineure |
| `backend/ontoforge/queries/nl.py` (`FR_EN`) | Lexique de repli propre à l'exemple livré (vocabulaire de domaine dans le code). Non utilisé par la recherche L65. | mineure |

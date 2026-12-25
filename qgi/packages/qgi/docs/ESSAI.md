# Essayer QGI dans votre application

*[English version](ESSAI.en.md)*

QGI est l'écran Requêtes d'OntoForge, sorti d'OntoForge : poser une question en français, la construire pas à pas, jouer à la Devinette, écrire du SPARQL. Il lui faut une base SPARQL et un emplacement dans une page.

Il vous faut : Node 20 ou plus récent, et l'adresse de votre base.

## 1. Vérifier la base (1 minute)

```bash
npm install ./qgi-0.2.1.tgz
npx qgi init https://votre-base/sparql -o qgi.setup.json
```

La commande lit le schéma, sans rien modifier, et affiche ce qu'elle a trouvé. Si la base demande un mot de passe :

```bash
export QGI_AUTHORIZATION="Basic $(printf 'utilisateur:motdepasse' | base64)"
```

Si cette étape échoue, la suite échouera aussi : le message dit pourquoi.

## 2. Donner accès à la base

**Cas simple** : la base est ouverte et accepte les appels de votre site (CORS). Passez à l'étape 3 avec son adresse complète.

**Autres cas** : ajoutez le relais à votre serveur Node. Il garde le mot de passe et ne laisse passer que la lecture.

```js
import { createRelay } from 'qgi/relay'

app.use('/sparql', createRelay({
  endpoint: process.env.SPARQL_URL,
  headers: { authorization: process.env.SPARQL_AUTHORIZATION },
  authorize: (req) => Boolean(req.session?.user), // votre contrôle d'accès
}))
```

Pour un premier essai sur votre poste, `authorize: () => true` convient. Ne le laissez pas en ligne.

En développement avec Vite, renvoyez `/sparql` vers ce serveur :

```js
// vite.config.js
server: { proxy: { '/sparql': 'http://localhost:3000' } }
```

## 3. Afficher le composant

En JavaScript :

```js
import { mountQgi } from 'qgi'
await mountQgi('#qgi', { endpoint: '/sparql', lang: 'fr' })
```

En React ou Vue, copiez le composant prêt à l'emploi, puis utilisez `<QgiSearch endpoint="/sparql" />` :

```bash
cp node_modules/qgi/examples/react/QgiSearch.jsx src/
cp node_modules/qgi/examples/vue/QgiSearch.vue src/
```

Au premier affichage, un écran montre la lecture de la source. Pour ne pas la refaire à chaque visite, passez le fichier de l'étape 1 dans l'option `setup`.

## 4. L'accorder à votre charte

```css
qgi-view { --qgi-accent: #a8431a; --qgi-bg: #fff; --qgi-radius: 4px; }
```

## 5. Ce qu'il faut essayer

1. Écrire une question avec vos mots : deux classes et une valeur, par exemple « commandes des clients de Lyon ». Entrée l'exécute.
2. « Reprendre en phrase guidée », ajouter une relation, exécuter.
3. La Devinette sur une classe de quelques dizaines d'éléments.
4. Cliquer sur un objet des résultats pour voir ses détails, puis passer d'un objet lié à l'autre.
5. Le même écran sur un téléphone, ou dans un volet étroit.

## Vos retours

Les plus utiles : la version de l'application (React, Vue, autre), le type de base (GraphDB, Fuseki, Virtuoso…), sa taille, le message affiché en cas d'échec, et les questions mal comprises, mot pour mot.

Déjà connu :

- Essayé avec Chromium et React ; pas encore avec Firefox, Safari ni une base de production.
- Les données rangées seulement dans des graphes nommés ne sont pas lues.
- Le français et l'anglais seulement.
- Les libellés de la base font la qualité des réponses : sans `rdfs:label`, QGI utilise les noms techniques.

Toutes les options et le dépannage sont dans le [README](../README.md).

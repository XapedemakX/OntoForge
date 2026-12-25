# QGI

*[English version](README.en.md)*

L'écran Requêtes d'OntoForge, utilisable dans n'importe quelle application. On lui donne l'adresse d'une base SPARQL : il lit la source, se configure, puis répond aux questions en langage courant. C'est le même code que dans OntoForge, sans son serveur.

> Paquet privé, version 0.2.1. Il n'est publié sur aucun registre : il s'installe depuis un fichier `.tgz`.

## Démarrer en 5 minutes

**1. Installer l'archive**

```bash
# dans votre application, avec le fichier reçu
npm install ./qgi-0.2.1.tgz
```

Le paquet n'installe aucune autre dépendance. Pour un premier essai guidé, suivez [`docs/ESSAI.md`](docs/ESSAI.md).

**2. L'afficher**

```html
<div id="qgi"></div>
<script type="module">
  import { mountQgi } from 'qgi'
  await mountQgi('#qgi', { endpoint: '/sparql' })
</script>
```

Un import par nom (`'qgi'`) demande un outil de construction (Vite, webpack, esbuild). Sans outil, copiez le dossier `dist/` et importez `./vendor/qgi.js`.

**3. Vérifier que la base accepte le navigateur**

| Votre base | Ce qu'il faut faire |
|---|---|
| Sur le même site que la page | Rien : `endpoint: '/sparql'` |
| Sur un autre site, ouverte à tous | Y autoriser votre site (CORS), puis donner l'adresse complète |
| Protégée par mot de passe, ou sans CORS | Utiliser le [relais](#base-protégée--le-relais) |

Des exemples complets pour HTML, React, Vue et Express sont dans [`examples/`](examples/).

## L'initialisation

Au premier affichage, QGI lit le schéma déclaré (OWL, RDFS) et un échantillon des données : classes, relations, attributs, libellés, petites listes de valeurs. Un écran montre l'avancement. Toutes les requêtes sont en lecture seule et bornées.

- **Avec un schéma**, les règles déclarées font foi.
- **Sans schéma**, QGI déduit classes et relations des données. Une relation rare peut manquer si elle n'est pas dans l'échantillon, et les noms techniques remplacent les libellés absents.
- **Si une étape échoue**, l'initialisation continue et le signale en bas du composant.

Les données placées uniquement dans des graphes nommés ne sont pas lues : la base doit les exposer dans son graphe par défaut.

### La préparer à l'avance

Pour une grande base, faites la lecture une fois et livrez le résultat avec l'application. Le composant démarre alors sans relire la source.

```bash
npx qgi init https://base.example.org/sparql -o qgi.setup.json
```

```js
const setup = await (await fetch('/qgi.setup.json')).json()
await mountQgi('#qgi', { endpoint: '/sparql', setup })
```

Relancez la commande quand le schéma change. Le fichier contient les noms des classes et des valeurs de votre base, mais ni son adresse ni son mot de passe. Si la base demande un identifiant, mettez l'en-tête complet dans la variable `QGI_AUTHORIZATION`. `npx qgi --help` donne toutes les options.

## Options de `mountQgi(cible, options)`

| Option | Rôle | Par défaut |
|---|---|---|
| `endpoint` | Adresse SPARQL, complète ou relative au site | obligatoire |
| `lang` | Langue des libellés. L'interface existe en français et en anglais | langue de la page |
| `modes` | Onglets affichés, voir ci-dessous. Le premier s'ouvre au départ | tous |
| `setup` | Initialisation déjà faite | lecture de la source |
| `theme` | `{ scheme, density, tokens }` | `auto`, `comfortable` |
| `live` | `true` : résultats pendant la frappe dès l'ouverture | non, la case « Résultats en direct » les allume |
| `headers` | Fonction qui renvoie des en-têtes pour chaque appel | aucun |
| `init` | Réglages de la lecture : `sample`, `maxClasses`, `exclude`, `budgetMs`… | |
| `onProgress` | Appelée à chaque étape de l'initialisation | |
| `method`, `timeoutMs` | Appels SPARQL | |
| `allowLocal` | Autorise une base sur `localhost` depuis une page qui ne l'est pas | `false` |
| `config`, `adapters` | Configuration fine et adaptateurs de l'hôte | |
| `fetch` | Remplace le `fetch` du navigateur | |

| Mode | Usage |
|---|---|
| `search` | Écrire une question : « véhicules fabriqués par Renault » |
| `guided` | Construire la question pas à pas |
| `guess` | La Devinette : QGI retrouve un élément en posant des questions oui / non |
| `free` | Écrire du SPARQL, avec complétion. Masqué si le composant fait moins de 700 px de large |

Dans tous les modes, cliquer sur un objet ouvre ses détails : attributs, liens et objets qui pointent vers lui. Le panneau se place à côté des résultats, ou en plein écran si le composant fait moins de 720 px de large. Il ne demande aucun réglage ; chaque ouverture envoie quatre ou cinq requêtes de lecture à la base.

La promesse renvoie un objet :

- `element` : le composant. `element.open({ text: '…' })` y ouvre une question.
- `setup` : l'initialisation utilisée, à enregistrer en JSON si besoin.
- `refresh()` : relit la source.
- `destroy()` : retire le composant.

En cas d'échec, la promesse est rejetée avec une `InitError` (sa cause est dans `initCode`). Le composant reste affiché, avec l'explication et un bouton « Réessayer ».

### Sans JavaScript

```html
<script type="module" src="/vendor/qgi.js"></script>
<qgi-view endpoint="/sparql"></qgi-view>
```

L'attribut `endpoint` n'accepte que le site de la page. Pour une autre adresse, utilisez `mountQgi`.

### Écouter le composant

Les événements remontent dans la page : `qgi-ready`, `qgi-query-change`, `qgi-results`, `qgi-error`, `qgi-mode-change`…

```js
qgi.element.addEventListener('qgi-results', (e) => console.log(e.detail))
```

### L'habiller

```css
qgi-view { --qgi-accent: #a8431a; --qgi-radius: 4px; --qgi-font: Inter, sans-serif; }
```

Sans réglage, le composant a les couleurs d'OntoForge, claires ou sombres selon l'appareil (`theme: { scheme: 'light' }` pour fixer). Il est isolé de vos styles et ne change pas ceux de la page. La police est celle de la page.

| Variable | Usage |
|---|---|
| `--qgi-accent`, `--qgi-accent-ink` | Bouton principal, onglet actif, relations ; texte posé dessus |
| `--qgi-bg`, `--qgi-surface`, `--qgi-surface-2` | Fond, cartes, en-têtes |
| `--qgi-ink`, `--qgi-muted` | Texte, texte secondaire |
| `--qgi-border`, `--qgi-border-strong` | Bordures, bordures des champs |
| `--qgi-radius`, `--qgi-font`, `--qgi-font-mono` | Angles, polices |

La liste complète est dans `TOKENS`, exporté par le paquet. La mise en page suit la largeur du composant, pas celle de la fenêtre : il passe en version téléphone dans un volet étroit.

## Base protégée : le relais

**Ne mettez jamais le mot de passe d'une base dans la page** : toute personne qui l'ouvre peut le lire, `headers` compris. Le relais le garde sur votre serveur.

```js
import express from 'express'
import { createRelay } from 'qgi/relay'

const app = express()
app.use('/sparql', createRelay({
  endpoint: process.env.SPARQL_URL,
  headers: { authorization: process.env.SPARQL_AUTHORIZATION },
  authorize: (req) => Boolean(req.session?.user), // votre contrôle d'accès
}))
```

Il fonctionne aussi avec un serveur `node:http`. Il ne laisse passer que les requêtes de lecture, vers la seule adresse configurée, avec des tailles et des délais bornés.

- **Le relais n'est pas une authentification.** Sans `authorize`, toute personne qui atteint votre serveur peut lire la base.
- Donnez-lui un compte en lecture seule : c'est votre deuxième protection. Si votre base sait interroger d'autres serveurs (`SERVICE`), coupez cette fonction ou limitez ses sorties réseau.
- Derrière un mandataire qui réécrit l'en-tête `Host`, ajoutez l'adresse publique de la page dans `allowedOrigins`.
- `default-graph-uri` et `named-graph-uri` sont refusés.
- Les autres réglages sont `maxBodyBytes`, `timeoutMs` et `maxResponseBytes`.

## Entrées du paquet

| Import | Contenu | Taille gzip |
|---|---|---|
| `qgi` | Le composant complet | environ 455 Kio |
| `qgi/lite` | Le composant sans l'éditeur SPARQL enrichi (champ de texte simple) | environ 320 Kio |
| `qgi/core` | Le moteur seul : phrase vers SPARQL, initialisation. Navigateur et Node | |
| `qgi/relay` | Le relais, pour Node | |

Les types TypeScript sont inclus. L'import est possible en rendu serveur ; appelez `mountQgi` dans le navigateur.

## Politique de sécurité de contenu (CSP)

`script-src 'self'`, `style-src 'self'` et `img-src data:` (la mascotte) suffisent dans un navigateur récent. `connect-src` doit autoriser l'adresse de la base si elle est sur un autre site.

## Dépannage

| Message | Cause probable | Solution |
|---|---|---|
| La source ne répond pas à cette page | Base arrêtée, ou CORS absent | Tester l'adresse avec `npx qgi init`. Si la commande passe, c'est le CORS : l'activer ou utiliser le relais |
| La source refuse l'accès | Identifiant demandé | Le relais |
| L'adresse de la source n'est pas utilisable | Adresse mal écrite, base locale depuis une page en ligne, ou en-têtes sans https | Corriger l'adresse, ou `allowLocal` pour un essai |
| Rien d'exploitable n'y a été trouvé | Base vide, graphes nommés, ou données sans type | Exposer les données dans le graphe par défaut |
| La source met trop de temps à répondre | Grande base | Préparer l'initialisation avec `qgi init` |
| Une classe ou une relation manque | Elle est rare, ou au-delà des limites | Augmenter `init.sample` ou `init.maxClasses`, ou déclarer le schéma |

## Construire l'archive

```bash
# dans le dépôt OntoForge, dossier qgi/
npm ci && npm run build
npm pack -w packages/qgi          # produit qgi-0.2.1.tgz
```

## Voir la démonstration

```bash
# dans le dépôt, dossier qgi/, après npm run build
npm run demo:portal               # http://127.0.0.1:5190/
```

« Atelier Nord » est un portail fictif : QGI y apparaît en pleine page et dans un tiroir latéral, branché sur un vrai moteur SPARQL.

## Limites connues

- Node 20 ou plus récent. Les essais ont été faits avec Node 22 et Chromium. Firefox et Safari : À VÉRIFIER.
- Le relais a été essayé devant une base de test protégée par mot de passe, pas encore devant une base de production.
- Les traductions Cypher, Curiosity et GraphQL demandent le serveur d'OntoForge : sans lui, seul le SPARQL est affiché.
- QGI ne raisonne pas : il suit les sous-classes, super-propriétés et inverses déclarées, sans moteur d'inférence.
- La licence reste à choisir. En attendant, tous droits réservés.

`node packages/qgi/demo/artifact/build.mjs <dossier>` assemble le même portail sans serveur : la base et le moteur SPARQL tournent dans la page.

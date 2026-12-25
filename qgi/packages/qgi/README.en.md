# QGI

*[Version française](README.md)*

OntoForge's Queries screen, usable in any application. Give it the address of a SPARQL database: it reads the source, configures itself, then answers questions in plain language. It is the same code as in OntoForge, without its server.

> Private package, version 0.2.1. It is not published on any registry: install it from a `.tgz` file.

## Start in 5 minutes

**1. Install the archive**

```bash
# in your application, with the file you received
npm install ./qgi-0.2.1.tgz
```

The package installs no other dependency. For a guided first trial, follow [`docs/ESSAI.en.md`](docs/ESSAI.en.md).

**2. Show it**

```html
<div id="qgi"></div>
<script type="module">
  import { mountQgi } from 'qgi'
  await mountQgi('#qgi', { endpoint: '/sparql' })
</script>
```

Importing by name (`'qgi'`) needs a build tool (Vite, webpack, esbuild). Without one, copy the `dist/` folder and import `./vendor/qgi.js`.

**3. Check that the database accepts the browser**

| Your database | What to do |
|---|---|
| On the same site as the page | Nothing: `endpoint: '/sparql'` |
| On another site, open to everyone | Allow your site there (CORS), then give the full address |
| Password-protected, or without CORS | Use the [relay](#protected-database-the-relay) |

Full examples for HTML, React, Vue and Express are in [`examples/`](examples/).

## Setup phase

On first display, QGI reads the declared schema (OWL, RDFS) and a sample of the data: classes, relations, attributes, labels, short value lists. A screen shows progress. Every query is read-only and bounded.

- **With a schema**, declared rules prevail.
- **Without a schema**, QGI infers classes and relations from the data. A rare relation may be missing if it is not in the sample, and technical names stand in for missing labels.
- **If a step fails**, setup carries on and says so at the bottom of the component.

Data held only in named graphs is not read: the database must expose it in its default graph.

### Preparing it beforehand

For a large database, read it once and ship the result with the application. The component then starts without reading the source again.

```bash
npx qgi init https://db.example.org/sparql --lang en -o qgi.setup.json
```

```js
const setup = await (await fetch('/qgi.setup.json')).json()
await mountQgi('#qgi', { endpoint: '/sparql', setup })
```

Run the command again when the schema changes. The file contains the names of your classes and values, but neither the address nor the password. If the database needs credentials, put the full header in the `QGI_AUTHORIZATION` variable. `npx qgi --help` lists every option (in French).

## Options of `mountQgi(target, options)`

| Option | Purpose | Default |
|---|---|---|
| `endpoint` | SPARQL address, full or relative to the site | required |
| `lang` | Label language. The interface exists in French and English | page language |
| `modes` | Tabs shown, see below. The first one opens at start | all |
| `setup` | Setup already done | reads the source |
| `theme` | `{ scheme, density, tokens }` | `auto`, `comfortable` |
| `live` | `true`: results while typing from the start | off, the “Live results” box turns them on |
| `headers` | Function returning headers for each call | none |
| `init` | Reading settings: `sample`, `maxClasses`, `exclude`, `budgetMs`… | |
| `onProgress` | Called at each setup step | |
| `method`, `timeoutMs` | SPARQL calls | |
| `allowLocal` | Allows a database on `localhost` from a page that is not local | `false` |
| `config`, `adapters` | Fine configuration and host adapters | |
| `fetch` | Replaces the browser's `fetch` | |

| Mode | Use |
|---|---|
| `search` | Type a question: “vehicles made by Renault” |
| `guided` | Build the question step by step |
| `guess` | Guess mode: QGI finds an item by asking yes / no questions |
| `free` | Write SPARQL, with completion. Hidden when the component is under 700 px wide |

In every mode, clicking an object opens its details: attributes, links and the objects that point to it. The panel sits next to the results, or covers the screen when the component is under 720 px wide. It needs no setting; each opening sends four or five read queries to the database.

The promise returns an object:

- `element`: the component. `element.open({ text: '…' })` opens a question in it.
- `setup`: the setup used, to save as JSON if needed.
- `refresh()`: reads the source again.
- `destroy()`: removes the component.

On failure, the promise is rejected with an `InitError` (the cause is in `initCode`). The component stays on screen with the explanation and a “Try again” button.

### Without JavaScript

```html
<script type="module" src="/vendor/qgi.js"></script>
<qgi-view endpoint="/sparql"></qgi-view>
```

The `endpoint` attribute only accepts the page's own site. For another address, use `mountQgi`.

### Listening to the component

Events bubble up to the page: `qgi-ready`, `qgi-query-change`, `qgi-results`, `qgi-error`, `qgi-mode-change`…

```js
qgi.element.addEventListener('qgi-results', (e) => console.log(e.detail))
```

### Styling it

```css
qgi-view { --qgi-accent: #a8431a; --qgi-radius: 4px; --qgi-font: Inter, sans-serif; }
```

Without any setting, the component has OntoForge's colours, light or dark following the device (`theme: { scheme: 'light' }` to force one). It is isolated from your styles and does not change the page's. It uses the page font.

| Variable | Use |
|---|---|
| `--qgi-accent`, `--qgi-accent-ink` | Main button, active tab, relations; text on top |
| `--qgi-bg`, `--qgi-surface`, `--qgi-surface-2` | Background, cards, headers |
| `--qgi-ink`, `--qgi-muted` | Text, secondary text |
| `--qgi-border`, `--qgi-border-strong` | Borders, field borders |
| `--qgi-radius`, `--qgi-font`, `--qgi-font-mono` | Corners, fonts |

The full list is in `TOKENS`, exported by the package. The layout follows the width of the component, not of the window: it switches to its phone layout in a narrow panel.

## Protected database: the relay

**Never put a database password in the page**: anyone who opens it can read it, `headers` included. The relay keeps it on your server.

```js
import express from 'express'
import { createRelay } from 'qgi/relay'

const app = express()
app.use('/sparql', createRelay({
  endpoint: process.env.SPARQL_URL,
  headers: { authorization: process.env.SPARQL_AUTHORIZATION },
  authorize: (req) => Boolean(req.session?.user), // your access control
}))
```

It also works with a `node:http` server. It only lets read queries through, to the single configured address, with bounded sizes and delays.

- **The relay is not authentication.** Without `authorize`, anyone who reaches your server can read the database.
- Give it a read-only account: that is your second protection. If your database can query other servers (`SERVICE`), turn that off or restrict its outbound network.
- Behind a proxy that rewrites the `Host` header, add the page's public address to `allowedOrigins`.
- `default-graph-uri` and `named-graph-uri` are refused.
- Other settings are `maxBodyBytes`, `timeoutMs` and `maxResponseBytes`.

## Package entry points

| Import | Content | Gzip size |
|---|---|---|
| `qgi` | The full component | about 455 KiB |
| `qgi/lite` | The component without the rich SPARQL editor (plain text field) | about 320 KiB |
| `qgi/core` | The engine alone: sentence to SPARQL, setup. Browser and Node | |
| `qgi/relay` | The relay, for Node | |

TypeScript types are included. Importing works in server rendering; call `mountQgi` in the browser.

## Content security policy (CSP)

`script-src 'self'`, `style-src 'self'` and `img-src data:` (the mascot) are enough in a recent browser. `connect-src` must allow the database address if it is on another site.

## Troubleshooting

| Message | Likely cause | Fix |
|---|---|---|
| The source does not answer this page | Database down, or no CORS | Test the address with `npx qgi init`. If that works, CORS is the cause: enable it or use the relay |
| The source denies access | Credentials needed | The relay |
| The source address cannot be used | Mistyped address, local database from an online page, or headers without https | Fix the address, or `allowLocal` for a trial |
| Nothing usable was found | Empty database, named graphs, or untyped data | Expose the data in the default graph |
| The source takes too long to answer | Large database | Prepare the setup with `qgi init` |
| A class or relation is missing | It is rare, or beyond the limits | Raise `init.sample` or `init.maxClasses`, or declare the schema |

## Building the archive

```bash
# in the OntoForge repository, qgi/ folder
npm ci && npm run build
npm pack -w packages/qgi          # produces qgi-0.2.1.tgz
```

## See the demo

```bash
# in the repository, qgi/ folder, after npm run build
npm run demo:portal               # http://127.0.0.1:5190/
```

“Atelier Nord” is a fictional portal (in French): QGI appears there full page and in a side drawer, connected to a real SPARQL engine.

## Known limits

- Node 20 or later. Trials were run with Node 22 and Chromium. Firefox and Safari: TO BE CHECKED.
- The relay was tried in front of a password-protected test database, not yet in front of a production one.
- Cypher, Curiosity and GraphQL translations need OntoForge's server: without it, only SPARQL is shown.
- QGI does not reason: it follows declared subclasses, super-properties and inverses, without an inference engine.
- The licence is still to be chosen. Until then, all rights reserved.

`node packages/qgi/demo/artifact/build.mjs <folder>` builds the same portal without a server: the database and SPARQL engine run in the page.

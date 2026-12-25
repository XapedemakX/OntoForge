# Trying QGI in your application

*[Version française](ESSAI.md)*

QGI is OntoForge's Queries screen, taken out of OntoForge: ask a question in plain language, build it step by step, play the guessing game, write SPARQL. It needs a SPARQL database and a place in a page.

You need Node 20 or later, and the address of your database.

## 1. Check the database (1 minute)

```bash
npm install ./qgi-0.2.1.tgz
npx qgi init https://your-database/sparql -o qgi.setup.json
```

The command reads the schema, changes nothing, and prints what it found. If the database needs a password:

```bash
export QGI_AUTHORIZATION="Basic $(printf 'user:password' | base64)"
```

If this step fails, the rest will too: the message says why.

## 2. Give access to the database

**Simple case**: the database is open and accepts calls from your site (CORS). Go to step 3 with its full address.

**Other cases**: add the relay to your Node server. It keeps the password and only lets reads through.

```js
import { createRelay } from 'qgi/relay'

app.use('/sparql', createRelay({
  endpoint: process.env.SPARQL_URL,
  headers: { authorization: process.env.SPARQL_AUTHORIZATION },
  authorize: (req) => Boolean(req.session?.user), // your access control
}))
```

For a first trial on your own machine, `authorize: () => true` will do. Do not leave it online.

In development with Vite, forward `/sparql` to that server:

```js
// vite.config.js
server: { proxy: { '/sparql': 'http://localhost:3000' } }
```

## 3. Show the component

In JavaScript:

```js
import { mountQgi } from 'qgi'
await mountQgi('#qgi', { endpoint: '/sparql', lang: 'en' })
```

In React or Vue, copy the ready-made component, then use `<QgiSearch endpoint="/sparql" lang="en" />`:

```bash
cp node_modules/qgi/examples/react/QgiSearch.jsx src/
cp node_modules/qgi/examples/vue/QgiSearch.vue src/
```

On first display, a screen shows the source being read. To avoid doing it on every visit, pass the file from step 1 in the `setup` option.

## 4. Match your branding

```css
qgi-view { --qgi-accent: #a8431a; --qgi-bg: #fff; --qgi-radius: 4px; }
```

## 5. What to try

1. Write a question in your own words: two classes and a value, such as “orders of customers in Lyon”. Enter runs it.
2. Open it as a guided sentence, add a relation, run it.
3. The guessing game on a class with a few dozen items.
4. Click an object in the results to see its details, then move from one linked object to another.
5. The same screen on a phone, or in a narrow panel.

## Your feedback

Most useful: the kind of application (React, Vue, other), the kind of database (GraphDB, Fuseki, Virtuoso…), its size, the message shown on failure, and any misunderstood question, word for word.

Already known:

- Tried with Chromium and React; not yet with Firefox, Safari or a production database.
- Data held only in named graphs is not read.
- French and English only.
- Labels in the database make the quality of the answers: without `rdfs:label`, QGI uses technical names.

All options and troubleshooting are in the [README](../README.en.md).

// Relais devant une base protégée : le navigateur appelle /sparql, le serveur ajoute le mot de passe.
//   npm install express qgi
//   QGI_OPEN=1 SPARQL_URL=https://base.interne/repositories/demo SPARQL_USER=lecture SPARQL_PASSWORD=… node server.mjs
import express from 'express'
import { createRelay } from 'qgi/relay'

const { SPARQL_URL, SPARQL_USER, SPARQL_PASSWORD, PORT = 3000 } = process.env

const relay = createRelay({
  endpoint: SPARQL_URL, // fixe : le navigateur ne la choisit pas
  headers: SPARQL_USER ? { authorization: 'Basic ' + Buffer.from(`${SPARQL_USER}:${SPARQL_PASSWORD}`).toString('base64') } : undefined,
  // à remplacer par le contrôle d'accès de l'application (session, jeton). Fermé par défaut ; QGI_OPEN=1 pour un essai local
  authorize: (req) => Boolean(req.session?.user) || process.env.QGI_OPEN === '1',
})

const app = express()
app.use('/sparql', relay)
app.use(express.static('public')) // la page qui appelle mountQgi('#qgi', { endpoint: '/sparql' })
app.listen(PORT, () => console.log(`http://localhost:${PORT}/`))

"""Petit endpoint SPARQL de test (L86) : sert les données de démo d'automaint (+ fichiers Turtle en plus) en lecture seule, sur 127.0.0.1.
Usage : python3 l86_sparql_endpoint.py PORT DONNEES.ttl [EXTRA.ttl …]. Outil de recette : jamais lancé par l'application."""
import sys
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from rdflib import Graph

port = int(sys.argv[1])
g = Graph()
for f in sys.argv[2:]:
    g.parse(f, format="turtle")


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _q(self, q):
        try:
            body = g.query(q).serialize(format="json")
            self.send_response(200)
            self.send_header("content-type", "application/sparql-results+json")
            self.end_headers()
            self.wfile.write(body)
        except Exception as e:  # requête illisible : 400, comme un vrai endpoint
            self.send_response(400)
            self.end_headers()
            self.wfile.write(str(e).encode())

    def do_POST(self):
        b = self.rfile.read(int(self.headers.get("content-length", 0))).decode()
        self._q(urllib.parse.parse_qs(b).get("query", [b])[0] if "urlencoded" in self.headers.get("content-type", "") else b)

    def do_GET(self):
        self._q(urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query).get("query", [""])[0])


ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()

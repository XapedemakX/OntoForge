"""QGI (L72) : exécute le SPARQL produit par le cœur TypeScript et compare les comptes à ceux des fixtures.

Entrée : un fichier JSON (ou l'entrée standard) `[{"id", "sparql", "counts"}]` écrit par le test d'exécution du paquet
(qgi/packages/core/test/execution.test.ts). Chaque requête est d'abord analysée en lecture seule
(backend/ontoforge/queries/endpoint.py::query_form : SELECT attendu), puis exécutée par le même chemin que les fixtures
(`export_fixtures._Ref.rows` : route /query/run, triplestore local Oxigraph chargé avec les données de démonstration
automaint, sans inférence, limite 5000). Sortie : JSON `{"ok": bool, "cases": n, "mismatches": [...]}` ; code 1 si un compte
diffère.

Usage : python3 qgi/tools/check_ts_sparql.py sorties.json
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "qgi" / "tools"))
import export_fixtures as ef  # noqa: E402  (ajoute backend/ et backend/tests au chemin)

KEYS = ("rows", "distinct_first_column", "first_column_values", "truncated", "columns")


def main(argv: list[str]) -> int:
    from ontoforge.queries.endpoint import query_form
    data = json.loads(Path(argv[0]).read_text(encoding="utf-8") if argv else sys.stdin.read())
    mismatches = []
    with ef._isolated_env():
        ref = ef._Ref()
        for c in data:
            form = query_form(c["sparql"])
            got = ref.rows({"sparql": c["sparql"]})
            exp = c["counts"]
            if form != "SELECT" or any(got[k] != exp[k] for k in KEYS):
                mismatches.append({"id": c["id"], "form": form, "got": {k: got[k] for k in KEYS if k != "first_column_values"},
                                   "expected": {k: exp[k] for k in KEYS if k != "first_column_values"}})
    print(json.dumps({"ok": not mismatches, "cases": len(data), "mismatches": mismatches}, ensure_ascii=False))
    return 1 if mismatches else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

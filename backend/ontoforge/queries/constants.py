"""Constantes partagées de QGI (L71) : ``qgi_constants.json`` du paquet, copie octet pour octet de ``qgi/contracts/constants.json``
(le dépôt QGI est la source ; l'image Docker n'embarque que ``backend/``). Test : ``tests/test_l71_vocabulary_reference.py``."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

CONSTANTS_PATH = Path(__file__).with_name("qgi_constants.json")
CONSTANTS: dict[str, Any] = json.loads(CONSTANTS_PATH.read_text(encoding="utf-8"))


def words(key: str) -> set[str]:
    """Union fr + en d'une liste de mots des constantes (`stop_words`, `negation`…)."""
    return {w for ws in CONSTANTS[key].values() for w in ws}

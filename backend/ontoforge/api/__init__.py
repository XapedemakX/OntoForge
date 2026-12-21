"""Routers REST d'OntoForge (préfixe /api, CONTRACTS.md §2)."""
from . import admin, llm_custom, akinator, analysis, auth, assistant, business_map, editing, files, krk, local_store, projects, queries, query_config, releases, schema_import, settings, sharing, system, versions, workshop, workshop_exports

ROUTERS = [system.router, auth.router, krk.router, projects.router, analysis.router, assistant.router, settings.router, editing.router, business_map.router, files.router, queries.router, local_store.router, versions.router, releases.router, sharing.router, admin.router, query_config.router, schema_import.router, workshop.router, workshop_exports.router, akinator.router, llm_custom.router]

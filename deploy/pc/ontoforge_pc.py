"""Point d'entrée de l'exécutable « OntoForge sur ton PC » (PyInstaller) et du lanceur depuis les sources.

Avec ``--ontoforge-worker`` l'exécutable joue le rôle de l'interpréteur Python pour les processus fils isolés (SHACL, requêtes du
triplestore local, inférence) : voir backend/ontoforge/childproc.py. Ce test doit rester AVANT tout autre import lourd.
"""
import multiprocessing
import sys

if __name__ == "__main__":
    multiprocessing.freeze_support()
    if len(sys.argv) > 1 and sys.argv[1] == "--ontoforge-worker":
        from ontoforge import childproc
        childproc.worker_main(sys.argv[2:])
        raise SystemExit(0)
    from ontoforge.pclauncher import main
    raise SystemExit(main())

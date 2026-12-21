"""Fournisseurs LLM par code (L90, D-L90-01 à 07).

Un administrateur écrit en Python le code d'un fournisseur (exemple : AWS Bedrock ou une fonction Lambda avec ``boto3``). Le code
est stocké avec un PROJET (``<projet>/llm-custom.json``), il suit le projet à l'export ``.krk`` et il s'exécute DANS le processus
du serveur, sans bac à sable (choix de Jerem, D-L90-01). Garde : le code ne s'exécute que s'il est approuvé par un administrateur
de l'instance, approbation liée à l'empreinte SHA-256 du code (D-L90-06) ; drapeau ``ONTOFORGE_CUSTOM_LLM`` éteint par défaut.

- ``model`` : modèle ``CustomCodeConfig`` (``ProviderConfig`` de genre ``custom_code``), stockage, vues, export / import ;
- ``runtime`` : chargement du code, adaptateur vers l'interface ``Provider`` de l'assistant, bornes, masquage des secrets ;
- ``packages`` : packages Python de l'instance (installation depuis une liste ou téléversement) ;
- ``templates`` : gabarits de départ (compatible OpenAI, Bedrock, Lambda).
"""

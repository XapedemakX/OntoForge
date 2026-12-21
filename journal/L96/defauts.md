# L96 : défauts et limites relevés

« mileage over 1000 » (« over » lu comme `covers`) : corrigé après la revue de sécurité (SEC-L96-04).

| Constat | Effet | Suite |
|---|---|---|
| « vehicles without mileage » : négation devant un attribut sans valeur | non appliquée, mais signalée sous la barre | lot dédié si Jerem le veut (filtre « non renseigné ») |
| « Model made by renault not toyota » : négation d'une seconde valeur | « not » et « toyota » signalés, non appliqués | à trancher |
| « isn't », « doesn't » non compris | signalés non reconnus | à trancher |
| « that » n'est pas un mot vide (« which » l'est) : « Model that is … » signale « that » | bruit dans les notes, y compris sans négation ; existait avant L96 | ajout simple aux constantes |
| Même relation affirmée deux fois (« made by renault and made by renault or toyota ») : la seconde part de la marque, résultat vide sans signalement | faux ; existait avant L96, sans rapport avec la négation | à corriger (même règle que SEC-L96-01, étendue aux phrases positives) |
| Attribut avec un texte entre guillemets de plus de 200 caractères sous négation : texte tronqué puis nié | cas extrême, note « élargi » inexacte | mineur |
| « Renault Trucks de France » coupé au mot vide | existait avant L95 | à trancher |

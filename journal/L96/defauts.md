# L96 : défauts et limites relevés

| Constat | Effet | Suite |
|---|---|---|
| « vehicles without mileage » : négation devant un attribut sans valeur | non appliquée, mais signalée sous la barre | lot dédié si Jerem le veut (filtre « non renseigné ») |
| « Model made by renault not toyota » : négation d'une seconde valeur | « not » et « toyota » signalés, non appliqués | à trancher |
| « isn't », « doesn't » non compris | signalés non reconnus | à trancher |
| « that » n'est pas un mot vide (« which » l'est) : « Model that is … » signale « that » | bruit dans les notes, y compris sans négation ; existait avant L96 | ajout simple aux constantes |
| « mileage over 1000 » : « over » rapproché par tolérance de frappe de la relation `covers` | phrase mal lue ; existait avant L96 | à corriger : résultat trompeur |
| « Renault Trucks de France » coupé au mot vide | existait avant L95 | à trancher |

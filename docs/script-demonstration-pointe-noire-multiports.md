# Script de démonstration — Bess Maritime à Pointe-Noire

## Objectif

Présenter à un collègue la surveillance coordonnée de trois ports : Abidjan, San-Pédro et Pointe-Noire, avec un focus opérationnel sur Pointe-Noire.

Durée recommandée : 7 minutes, vidéo Bess Maritime de 30 secondes en ouverture.

Message clé : **chaque port possède sa propre zone, ses propres alertes et son propre historique ; aucune donnée vide ou non certifiée ne doit être remplacée par un navire simulé.**

## Avant la démonstration

Vérifier seulement les statuts, sans afficher de secret :

```text
AIS backend              présent / absent
MyShipTracking           présent / absent / refusé
Supabase                  disponible / indisponible
Dernière PositionReport  horodatage UTC
Dernière écriture         horodatage UTC
```

Pour MyShipTracking, ne lancer qu’une requête de zone en mode `simple` si le budget du jour est disponible. Le test réalisé pour Abidjan a reçu HTTP 401 ; il faut donc corriger ou régénérer la clé avant de présenter MyShipTracking comme source active.

## 0:00–0:30 — Ouverture vidéo

**À l’écran :** vidéo Bess Maritime, radar, pipeline AIS, geofencing.

**À dire :**

> Bess Maritime est un poste de surveillance multi-ports pour Abidjan, San-Pédro et Pointe-Noire. Nous séparons toujours la donnée observée, la donnée classifiée et le niveau de confiance.

## 0:30–1:15 — Carte générale

Ouvrir la carte Afrique de l’Ouest et montrer les trois repères portuaires.

**À dire :**

> Les trois ports sont suivis comme des zones indépendantes. Une position est classée à partir de ses coordonnées. Le nom d’un port ou d’un registre ne suffit pas à prouver la présence actuelle d’un navire.

Montrer les informations suivantes :

- zone calculée ;
- distance au port le plus proche ;
- fournisseur ;
- `is_demo` ;
- `received_at` ;
- vitesse et cap.

## 1:15–2:15 — Focus Pointe-Noire

Sélectionner Pointe-Noire.

**À dire :**

> Pointe-Noire possède son propre centre géographique, sa zone de surveillance et sa zone rapprochée. Une alerte créée ici doit porter `port = pointe-noire` et ne doit pas être mélangée avec une alerte d’Abidjan ou de San-Pédro.

Présenter deux niveaux :

- zone de surveillance : approche et départs ;
- zone rapprochée : quais, chenaux et terminaux.

Afficher les champs d’une position réelle :

```text
MMSI
nom AIS si disponible
latitude / longitude
sog / cog
provider
received_at
zone = pointe-noire
```

Si la liste est vide, dire exactement :

> Aucune position live réelle observée à Pointe-Noire pendant cette fenêtre. Le flux peut être configuré sans qu’une trame valide soit reçue localement.

Ne pas afficher de nom issu d’un registre comme s’il s’agissait d’un navire présent.

## 2:15–3:00 — Alertes Pointe-Noire

Présenter les règles, sans prétendre qu’elles sont des règles portuaires officielles tant qu’elles ne sont pas validées localement.

### Entrée et sortie

```text
outside → surveillance       entrée dans la zone large
surveillance → inner_harbor  entrée dans la zone rapprochée
inner_harbor → surveillance  sortie de la zone rapprochée
surveillance → outside       sortie de la zone surveillée
```

Chaque clé de déduplication doit contenir :

```text
port + mmsi + type + fenêtre temporelle
```

### Dérive ou mouvement inattendu

Ne déclencher qu’après plusieurs positions cohérentes, par exemple lorsque la vitesse est comprise entre 0,3 et 1,2 nœud et que le navire est attendu au mouillage ou à quai.

### Vitesse excessive

Utiliser un seuil propre à Pointe-Noire dans la configuration, et non la règle spécifique au chenal de Vridi. Le seuil initial doit être marqué « à calibrer » jusqu’à validation par l’équipe locale.

### Signal perdu

Créer une alerte uniquement pour un MMSI précédemment observé dans la zone et dont la dernière position réelle dépasse la fenêtre configurée, par exemple 45 minutes.

## 3:00–3:45 — Comparaison des trois ports

Afficher successivement les trois filtres.

**À dire :**

> Abidjan, San-Pédro et Pointe-Noire utilisent le même contrat de données, mais pas le même contexte géographique. Le port est toujours inclus dans l’alerte, le rapport, la clé de cooldown et l’historique.

| Port | Centre | Focus de démonstration |
|---|---|---|
| Abidjan | 5.3167, -4.0333 | vitesse et chenal de Vridi |
| San-Pédro | 4.7483699, -6.6357778 | couverture réelle et entrée/sortie |
| Pointe-Noire | -4.78, 11.86 | zone rapprochée, mouillage et signal perdu |

Les rayons de 12 NM et 1,5 NM sont des paramètres techniques de départ. Ils doivent être ajustés avec les procédures et cartes nautiques locales.

## 3:45–5:15 — SAR/AIS

**À dire :**

> L’AIS montre les émissions des navires. Le SAR fournit une observation radar indépendante. Nous comparons les deux autour de la même heure et dans la même zone.

Pour Pointe-Noire :

1. sélectionner une scène Sentinel-1 couvrant l’approche et le port ;
2. enregistrer `scene_id` et `acquired_at` ;
3. détecter les cibles maritimes ;
4. charger les AIS réels autour de l’heure d’acquisition ;
5. calculer une distance dynamique selon vitesse et délai ;
6. produire un statut d’association.

Présenter ces statuts :

```text
matched          cible SAR associée à un MMSI AIS plausible
potential_dark   cible SAR sans AIS plausible
stale_ais        AIS trop ancien pour conclure
ambiguous        plusieurs MMSI compatibles
human_review     validation opérateur requise
```

**Phrase de prudence :**

> Une cible SAR sans AIS n’est pas automatiquement un navire clandestin. Cela peut être une coupure AIS, un retard de couverture, un petit objet ou un faux positif.

## 5:15–6:00 — MyShipTracking et maîtrise des crédits

**À dire :**

> MyShipTracking reste une source complémentaire d’AIS terrestre. La clé est uniquement côté backend. Nous interrogeons une zone, en mode simple, avec cache et budget. Nous ne faisons pas une requête par navire.

Règles de gestion :

- une requête maximale par zone et par fenêtre de budget ;
- cache de 15 minutes minimum ;
- aucun appel si le budget est atteint ;
- arrêt sur HTTP 401, 402 ou 429 ;
- aucune relance automatique ;
- aucun affichage de la clé.

## 6:00–6:40 — Limites actuelles à dire honnêtement

> La classification San-Pédro existe dans le projet et les alertes de dérive et de signal perdu peuvent l’utiliser. En revanche, l’intégration MyShipTracking doit encore être étendue à San-Pédro, et la vitesse excessive est actuellement codée spécifiquement pour Vridi à Abidjan. Nous ne présentons donc pas ces fonctions comme totalement finalisées.

## 6:40–7:00 — Conclusion

> La valeur de Bess Maritime est la traçabilité multi-ports. Pour chaque événement, nous voulons savoir où, quand, avec quelle source et avec quel niveau de confiance. La prochaine étape est de valider les géométries nautiques et la couverture réelle à Pointe-Noire, puis d’étendre le même pipeline à San-Pédro sans consommer inutilement de crédits.

## Références

[1]: https://api.myshiptracking.com/ "MyShipTracking API Documentation"
[2]: https://api.myshiptracking.com/docs/vessels-in-zone "MyShipTracking Vessels In Zone"
[3]: https://documentation.dataspace.copernicus.eu/APIs.html "Copernicus Data Space APIs"
[4]: https://pmc.ncbi.nlm.nih.gov/articles/PMC8070621/ "A Synergic Integration of AIS Data and SAR Imagery"

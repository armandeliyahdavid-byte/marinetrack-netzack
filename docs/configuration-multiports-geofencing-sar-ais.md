# Bess Maritime — Configuration multi-ports

## Périmètre

Le périmètre opérationnel comprend trois ports distincts :

- Abidjan, Côte d’Ivoire : centre configuré `5.3167, -4.0333`.
- San-Pédro, Côte d’Ivoire : centre configuré `4.7483699, -6.6357778`.
- Pointe-Noire, Congo : centre configuré `-4.78, 11.86`.

Les coordonnées et rectangles actuels de `shared/portZones.ts` servent à classifier les positions. Ils ne doivent pas être présentés comme des limites nautiques officielles. Les rayons opérationnels ci-dessous sont des paramètres de départ à valider avec l’autorité portuaire et les équipes terrain.

## 1. Modèle de geofencing par port

Chaque port possède deux niveaux géographiques :

1. `surveillance` : zone large autour du port, destinée à observer les approches, les départs et les pertes de signal.
2. `inner_harbor` : zone rapprochée autour des quais, chenaux et terminaux, destinée aux alertes de vitesse, d’arrêt et de franchissement.

Ne pas utiliser un seul rectangle pour déclencher toutes les alertes. Le rectangle sert au tri rapide ; les alertes doivent utiliser la distance haversine ou une géométrie PostGIS autour du centre et, à terme, des polygones nautiques précis.

Configuration de départ, à traiter comme paramètres et non comme limites réglementaires :

```ts
type PortOperationsConfig = {
  id: "abidjan" | "san-pedro" | "pointe-noire";
  label: string;
  center: { latitude: number; longitude: number };
  surveillanceRadiusNm: number;
  innerHarborRadiusNm: number;
  excessiveSpeedKnots: number;
  driftSpeedMinKnots: number;
  driftSpeedMaxKnots: number;
  signalLostMinutes: number;
  cooldownMinutes: number;
};

export const PORT_OPERATIONS: PortOperationsConfig[] = [
  {
    id: "abidjan",
    label: "Abidjan",
    center: { latitude: 5.3167, longitude: -4.0333 },
    surveillanceRadiusNm: 12,
    innerHarborRadiusNm: 1.5,
    excessiveSpeedKnots: 12,
    driftSpeedMinKnots: 0.3,
    driftSpeedMaxKnots: 1.2,
    signalLostMinutes: 45,
    cooldownMinutes: 30,
  },
  {
    id: "san-pedro",
    label: "San-Pédro",
    center: { latitude: 4.7483699, longitude: -6.6357778 },
    surveillanceRadiusNm: 12,
    innerHarborRadiusNm: 1.5,
    excessiveSpeedKnots: 12,
    driftSpeedMinKnots: 0.3,
    driftSpeedMaxKnots: 1.2,
    signalLostMinutes: 45,
    cooldownMinutes: 30,
  },
  {
    id: "pointe-noire",
    label: "Pointe-Noire",
    center: { latitude: -4.78, longitude: 11.86 },
    surveillanceRadiusNm: 12,
    innerHarborRadiusNm: 1.5,
    excessiveSpeedKnots: 12,
    driftSpeedMinKnots: 0.3,
    driftSpeedMaxKnots: 1.2,
    signalLostMinutes: 45,
    cooldownMinutes: 30,
  },
];
```

Les valeurs de vitesse sont des seuils techniques de démonstration hérités du projet. Elles doivent être ajustées après observation du trafic local ; elles ne remplacent pas les procédures VTS ou les règles du port.

## 2. Règles d’alerte distinctes

### Entrée et sortie

Pour chaque MMSI, conserver la dernière zone connue et la nouvelle zone calculée :

- `outside → surveillance` : entrée dans la zone surveillée ;
- `surveillance → inner_harbor` : entrée dans la zone rapprochée ;
- `inner_harbor → surveillance` : sortie de la zone rapprochée ;
- `surveillance → outside` : sortie de la zone surveillée.

La clé de cooldown doit inclure le port :

```text
entry:abidjan:<mmsi>:<date_bucket>
entry:san-pedro:<mmsi>:<date_bucket>
entry:pointe-noire:<mmsi>:<date_bucket>
```

### Vitesse excessive

Déclencher uniquement si :

```text
zone = inner_harbor
sog > excessiveSpeedKnots
is_demo = false
provider autorisé
```

La clé de cooldown doit inclure `port`, `mmsi` et le type `excessive_speed`. Une position offshore ne doit pas produire cette alerte critique par défaut.

### Dérive au mouillage

Déclencher uniquement si le navire se trouve dans la zone surveillée du port et si :

```text
0.3 <= sog <= 1.2
statut attendu = au mouillage ou à quai
```

Cette alerte est un signal à examiner, pas une preuve de dérive dangereuse. Il faut comparer plusieurs positions, la direction du déplacement et la durée.

### Signal perdu

Pour chaque navire récemment observé dans la zone d’un port :

```text
now - max(received_at) > signalLostMinutes
```

Ne pas créer un signal perdu pour un navire qui n’a jamais été observé dans le port. Le job doit utiliser les positions réelles et un historique minimum ; les lignes `is_demo IS NULL`, `is_demo = true` et `provider = unknown` sont exclues.

## 3. Traitement technique

Le scanner doit exécuter les étapes suivantes :

1. Lire les dernières positions réelles de `public.ais_positions`.
2. Vérifier latitude, longitude, MMSI, `received_at`, `provider` et `is_demo`.
3. Classifier le port le plus proche et calculer la distance en NM.
4. Déterminer `outside`, `surveillance` ou `inner_harbor` pour chaque port.
5. Comparer avec l’état précédent du MMSI.
6. Appliquer les règles propres au port.
7. Dédupliquer avec `cooldown_key`.
8. Insérer dans `public.maritime_alerts` via le backend service-role uniquement.
9. Journaliser les compteurs sans exposer de clé : positions lues, positions rejetées, alertes créées, alertes ignorées par cooldown.

Le frontend ne doit jamais insérer directement des alertes avec une clé anon qui ne possède pas le droit INSERT.

## 4. Intégration SAR/AIS

### Pipeline recommandé

Pour chacune des trois AOI :

1. Définir un polygone ou une enveloppe autour du port et de son approche.
2. Rechercher dans Copernicus Data Space les scènes Sentinel-1 GRD couvrant l’AOI.
3. Sélectionner une scène avec une heure d’acquisition connue et enregistrer son identifiant.
4. Prétraiter la scène : calibration, filtrage speckle raisonnable, terre/mer et détection des objets maritimes.
5. Produire une table de détections SAR : `sar_scene_id`, `acquired_at`, `latitude`, `longitude`, `length_estimate`, `heading_estimate`, `detector_score`.
6. Charger les positions AIS reçues autour de l’heure d’acquisition, par exemple une fenêtre initiale de ±30 minutes.
7. Associer une cible SAR à un AIS avec un rayon dynamique : position AIS, vitesse, délai, incertitude et densité de trafic.
8. Si une cible n’a aucune association plausible, produire `potential_dark_vessel` avec score et hypothèses.
9. Soumettre les cas à une revue humaine avant notification critique.

### Statuts d’association

```text
matched             cible SAR associée à un MMSI AIS plausible
potential_dark      cible SAR sans AIS plausible dans la fenêtre
stale_ais            AIS présent mais trop ancien pour conclure
ambiguous            plusieurs MMSI compatibles
false_positive       cible rejetée après contrôle
human_review         décision opérateur attendue
```

Ne pas attribuer automatiquement un MMSI à une cible SAR non associée. Une absence d’association peut venir d’une panne AIS, d’une couverture insuffisante, d’un retard de données, d’un petit objet ou d’un faux positif.

### Schéma minimal conseillé

```sql
create table if not exists public.sar_detections (
  id bigint generated by default as identity primary key,
  port text not null check (port in ('abidjan', 'san-pedro', 'pointe-noire')),
  scene_id text not null,
  acquired_at timestamptz not null,
  latitude double precision not null,
  longitude double precision not null,
  length_estimate_m double precision,
  detector_score double precision,
  association_status text not null,
  matched_mmsi text,
  nearest_ais_distance_nm double precision,
  time_difference_minutes double precision,
  review_status text not null default 'pending',
  created_at timestamptz not null default now()
);

create index if not exists idx_sar_detections_port_time
  on public.sar_detections (port, acquired_at desc);
```

Créer cette table uniquement après validation du schéma et avec une migration séparée. Ne pas la créer automatiquement pendant une démonstration.

## 5. Démonstration au collègue

### Introduction — 45 secondes

> Bess Maritime surveille trois zones distinctes : Abidjan, San-Pédro et Pointe-Noire. Nous séparons la zone large de surveillance de la zone rapprochée des quais. Chaque alerte porte le nom du port, le MMSI, l’heure, la position et la source.

### Abidjan — 60 secondes

> À Abidjan, nous montrons l’approche, le chenal et la zone rapprochée. Une vitesse excessive n’est signalée que dans la zone rapprochée. Une position offshore ne crée pas d’alerte de vitesse de quai.

Montrer : état AIS, dernière position, distance au port, fournisseur, vitesse et historique.

### San-Pédro — 60 secondes

> San-Pédro possède son propre centre, sa propre zone et ses propres cooldowns. Les règles sont les mêmes au départ, mais les seuils et les limites doivent être calibrés avec les observations locales et les procédures du port.

Montrer la différence entre aucune position live réelle et une position AIS récente.

### Pointe-Noire — 60 secondes

> Pointe-Noire est traité comme une troisième zone indépendante. Une alerte créée à Abidjan ne doit jamais être confondue avec une alerte Pointe-Noire. Le port est identifié explicitement dans la clé de cooldown et dans le rapport.

### SAR/AIS — 90 secondes

> L’AIS indique ce que les navires déclarent. Le SAR fournit une observation radar indépendante. Nous comparons les deux à la même heure. Une cible SAR sans AIS proche devient une cible potentiellement non coopérative, pas un navire identifié automatiquement.

Montrer les quatre statuts : `matched`, `potential_dark`, `ambiguous`, `human_review`.

### Conclusion — 30 secondes

> La plateforme n’invente pas de présence. Elle montre la source, l’heure, la position et le niveau de confiance. Nous pouvons commencer gratuitement avec les flux AIS et les données ouvertes, puis n’activer une source payante ou une analyse SAR que lorsqu’un test prouve sa valeur.

## Références

[1]: https://api.myshiptracking.com/ "MyShipTracking API Documentation"
[2]: https://api.myshiptracking.com/docs/vessels-in-zone "MyShipTracking Vessels In Zone"
[3]: https://documentation.dataspace.copernicus.eu/APIs.html "Copernicus Data Space APIs"
[4]: https://pmc.ncbi.nlm.nih.gov/articles/PMC8070621/ "A Synergic Integration of AIS Data and SAR Imagery"

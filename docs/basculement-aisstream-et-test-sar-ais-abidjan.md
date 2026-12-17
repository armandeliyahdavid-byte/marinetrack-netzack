# Bess Maritime — Test SAR/AIS ouvert et basculement AISstream

## Résultat du test exécuté

### Catalogue SAR ouvert

Une recherche STAC publique Copernicus a été effectuée pour la BBOX Abidjan `[-4.8, 4.8, -3.2, 5.8]`, sans télécharger d’image.

Résultat : plusieurs scènes Sentinel-1 GRD couvrent l’AOI, dont notamment :

```text
S1C_IW_GRDH_1SDV_20261025T055410_20261025T055429_010037_01407A_351E_COG
Acquisition : 2026-10-25T05:54:10Z
```

La disponibilité de la scène est confirmée. La détection automatique des navires n’a pas été lancée, car une scène COG/ZIP doit d’abord être téléchargée et traitée dans un pipeline SAR dédié.

### AISstream lecture seule

Une écoute de 35 secondes a été lancée sur Abidjan, avec `PositionReport` et `ShipStaticData`, sans écriture Supabase.

```json
{
  "durationSeconds": 4,
  "closeCode": 1006,
  "totalMessages": 0,
  "positionReports": 0,
  "validPositions": 0,
  "invalidPositions": 0,
  "staticMessages": 0,
  "wroteToSupabase": false
}
```

Le code `1006` indique une fermeture anormale sans raison fournie par le serveur. Il ne faut pas interpréter ce résultat comme « aucun trafic à Abidjan ». Il faut vérifier la clé AISstream, le délai de souscription inférieur à trois secondes, la limite de connexions et la stabilité réseau avant de conclure.

La corrélation SAR/AIS n’est donc pas encore concluante : une scène SAR existe, mais aucun AIS exploitable n’a été capturé pendant cette écoute.

## Redémarrage automatique après changement de clé

### Projet WebDev / backend géré

Le serveur de développement redémarre déjà lorsqu’un fichier change. Pour une variable secrète, le processus doit toutefois être relancé afin de relire l’environnement. La procédure est :

1. modifier le secret dans le gestionnaire sécurisé du projet ;
2. redémarrer le serveur ou déclencher un nouveau déploiement depuis l’interface du projet ;
3. exécuter un endpoint de santé qui renvoie uniquement `configured: true/false` ;
4. ne jamais renvoyer la clé ni une partie de la clé ;
5. relancer un seul test contrôlé après redémarrage.

Le contrôle de santé recommandé :

```json
{
  "aisstream": {
    "configured": true,
    "connected": false,
    "lastMessageAt": null,
    "lastPositionReportAt": null
  },
  "myshiptracking": {
    "configured": true,
    "lastStatus": "disabled"
  }
}
```

Il ne doit pas appeler MyShipTracking. Il confirme uniquement la présence de configuration et l’état du worker.

### GitHub Actions gratuit

Pour une collecte périodique sans hébergement permanent :

```yaml
name: AISstream poll

on:
  schedule:
    - cron: "*/20 * * * *"
  workflow_dispatch:

jobs:
  poll:
    runs-on: ubuntu-latest
    timeout-minutes: 8
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: node scripts/github-aisstream-poll.mjs
        env:
          AISSTREAM_API_KEY: ${{ secrets.AISSTREAM_API_KEY }}
          SUPABASE_URL: ${{ secrets.SUPABASE_URL }}
          SUPABASE_SERVICE_ROLE_KEY: ${{ secrets.SUPABASE_SERVICE_ROLE_KEY }}
```

Le script ouvre une session AISstream courte, écrit seulement les positions valides, puis s’arrête. GitHub Actions relance une session propre à la prochaine fenêtre. Cette approche est préférable à un WebSocket permanent sur l’hébergement gratuit.

## Basculement entièrement vers AISstream

### Secrets à conserver

Conserver uniquement côté serveur ou dans les secrets GitHub :

```text
AISSTREAM_API_KEY
SUPABASE_URL
SUPABASE_SERVICE_ROLE_KEY
```

Désactiver ou retirer l’usage applicatif de :

```text
MYSHIPTRACKING_API_KEY
```

Il n’est pas nécessaire de supprimer immédiatement le secret. Le plus sûr est de désactiver tous les appels et de le supprimer ensuite après vérification du basculement.

### Source unique côté application

Le backend doit utiliser :

```text
provider = aisstream
is_demo = false
```

Les lectures opérationnelles doivent filtrer :

```text
is_demo = false
provider = aisstream
```

Le frontend ne doit plus appeler MyShipTracking ni afficher une source terrestre en fallback.

### Worker AISstream

Commande locale :

```bash
AISSTREAM_API_KEY="$AISSTREAM_API_KEY" \
SUPABASE_URL="$SUPABASE_URL" \
SUPABASE_SERVICE_ROLE_KEY="$SUPABASE_SERVICE_ROLE_KEY" \
pnpm worker:ais-supabase
```

Le worker doit :

- ouvrir le WebSocket côté serveur ;
- envoyer la souscription dans les trois secondes ;
- utiliser `PositionReport` et `ShipStaticData` ;
- décoder les trames binaires UTF-8 ;
- reconnecter avec backoff ;
- rejeter MMSI ou coordonnées invalides ;
- conserver `received_at` et `provider` ;
- écrire dans `public.ais_positions` avec `is_demo = false` ;
- journaliser les écritures Supabase et les rejets ;
- ne jamais écrire les secrets dans les logs.

La documentation AISstream précise que les connexions directes depuis le navigateur sont interdites, que la clé doit rester côté serveur, que la première souscription doit arriver sous trois secondes et qu’un compte est limité à trois connexions simultanées. [1]

### San-Pédro à ajouter au worker

Le worker actuel conserve les BBOX Abidjan et Pointe-Noire dans `PORTS_BBOX`. Pour le basculement complet sur les trois ports, ajouter San-Pédro au type et à la classification :

```ts
type PortName = "abidjan" | "san-pedro" | "pointe-noire" | "offshore";

const PORTS_BBOX = {
  abidjan: { south: 4.80, west: -4.80, north: 5.80, east: -3.20 },
  "san-pedro": { south: 4.55, west: -6.85, north: 4.95, east: -6.35 },
  "pointe-noire": { south: -5.50, west: 11.20, north: -4.20, east: 12.50 },
} as const;
```

La BBOX globale peut rester :

```ts
[[-6.0, -20.0], [20.0, 13.0]]
```

Les positions hors des trois rectangles sont conservées comme `offshore`, mais elles ne doivent pas déclencher les alertes portuaires critiques par défaut.

### Désactivation MyShipTracking

Retirer les appels à `getMyshipLive()` dans les procédures utilisées par la carte et remplacer le catalogue des sources par :

```ts
const activeSources = ["aisstream"] as const;
```

Conserver le module MyShipTracking uniquement derrière une fonctionnalité explicitement désactivée :

```text
MYSHIPTRACKING_ENABLED=false
```

Ne pas tenter de contourner une réponse HTTP 401 par des relances automatiques.

## Test de basculement recommandé

1. Redémarrer le backend.
2. Vérifier seulement `AISSTREAM_API_KEY=present`.
3. Lancer une écoute lecture seule de 60 secondes sur Abidjan.
4. Vérifier `SubscriptionConfirmation`.
5. Vérifier au moins un `PositionReport` ou documenter proprement une nouvelle fermeture 1006.
6. Lancer ensuite le worker avec écriture Supabase.
7. Contrôler une seule ligne récente dans `ais_positions`.
8. Vérifier `provider = aisstream`, `is_demo = false` et `received_at` récent.
9. Répéter séparément pour San-Pédro et Pointe-Noire.
10. N’activer les alertes qu’après réception de positions réelles.

## Références

[1]: https://aisstream.io/documentation "AISstream WebSocket documentation"
[2]: https://documentation.dataspace.copernicus.eu/APIs/STAC.html "Copernicus Data Space STAC API"
[3]: https://browser.stac.dataspace.copernicus.eu/collections/sentinel-1-grd "Copernicus Sentinel-1 GRD collection"

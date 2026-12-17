# Worker AISstream → Supabase

Ce worker reçoit les messages `PositionReport` et `ShipStaticData` d’AISstream, puis écrit côté serveur dans Supabase :

- `public.positions` : historique des positions avec `src = terrestrial`, `provider = aisstream`, `port` et `ts` UTC ;
- `public.navires` : dernier état connu par MMSI, avec position, vitesse, cap, statut et port.

## Étiquetage géographique

Le champ `port` est déterministe :

- `abidjan` : BBOX `south=5.10, west=-4.50, north=5.60, east=-3.50` ;
- `pointe-noire` : BBOX `south=-4.98, west=11.70, north=-4.62, east=12.15` ;
- `offshore` : position AIS reçue dans la zone AISstream mais hors des deux BBOX portuaires. Elle est conservée, et n’est pas supprimée.

Le worker ne déduit jamais `satellite` à partir de la distance. AISstream est enregistré comme `terrestrial`. Les positions S-AIS doivent provenir d’un fournisseur déclaré séparément.

## Variables d’environnement

Créer un fichier `.env` **hors Git** ou les secrets équivalents dans l’hébergement :

```env
AISSTREAM_API_KEY=...
SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=...

# Diagnostic temporaire, côté serveur uniquement
AIS_RAW_LOG=1
AIS_LOG_PORTS=abidjan,pointe-noire
```

La clé `SUPABASE_SERVICE_ROLE_KEY` est strictement serveur : ne jamais la préfixer par `VITE_`, ne jamais l’envoyer au navigateur et ne jamais l’insérer dans le code client.

## Installation et lancement

Depuis la racine du projet :

```bash
pnpm install
pnpm worker:ais-supabase
```

Le worker se reconnecte automatiquement après une fermeture WebSocket, regroupe les écritures toutes les 2 secondes ou 100 positions, et met à jour les snapshots par MMSI.

Avec `AIS_RAW_LOG=1`, chaque `PositionReport` valide classé dans un port choisi est écrit en JSON sur stdout sous l’événement `ais_raw_position`. Pour diagnostiquer uniquement Abidjan :

```bash
AIS_RAW_LOG=1 AIS_LOG_PORTS=abidjan pnpm worker:ais-supabase \
  | tee ais-abidjan.log \
  | jq 'select(.event == "ais_raw_position")'
```

Les compteurs périodiques `worker_stats` incluent `receivedByPort` pour comparer `abidjan`, `pointe-noire` et `offshore`. Désactiver `AIS_RAW_LOG` après le diagnostic afin d’éviter des logs volumineux.

## Vérification SQL

```sql
select port, src, count(*) as count, min(ts) as oldest, max(ts) as newest
from public.positions
where provider = 'aisstream'
  and ts > now() - interval '1 hour'
group by port, src
order by port, src;

select port, count(*) as vessels, avg(vitesse) as avg_speed
from public.navires
where src = 'terrestrial'
  and updated_at > now() - interval '10 minutes'
group by port
order by port;
```

## Exécution permanente

Pour un service 24/7, lancer cette commande dans un hébergement persistant avec redémarrage automatique, par exemple un processus Node supervisé :

```bash
pnpm worker:ais-supabase
```

Le worker doit rester dans un environnement où Node.js 22 fournit l’API WebSocket native. Ne pas le lancer dans un job ponctuel ou dans le navigateur.


## Worker Kpler → Supabase

Le worker `pnpm worker:kpler-supabase` interroge Kpler toutes les 60 secondes pour :

- Abidjan : `BBOX(positionGeometry, -4.80, 4.50, -3.50, 5.60)` ;
- Pointe-Noire : `BBOX(positionGeometry, 11.20, -5.50, 12.50, -4.20)`.

Il conserve la provenance native `posSrc`: `SAT` devient `satellite`, toute autre valeur devient `terrestrial`. Les écritures utilisent uniquement `SUPABASE_SERVICE_ROLE_KEY` côté serveur, avec `public.positions` pour l’historique et `public.navires` pour le dernier état.

Variables requises :

```env
KPLER_API_KEY=...
KPLER_BASE_URL=https://api.kpler.com/v2/maritime/ais-latest
SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=...
```

Le worker utilise l’authentification `Authorization: Basic ...` indiquée par le script Kpler fourni. Il ne doit jamais être lancé dans le navigateur et ne doit pas utiliser de clé `VITE_` ou Supabase anon pour écrire.

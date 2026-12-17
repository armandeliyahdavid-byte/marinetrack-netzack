# Rapport de validation — Bess Radar Marine

**Date :** 29 septembre 2026  
**Production testée :** https://marinetrack-d4ejbwex.manus.space/  
**Projet Supabase détecté :** `<project-ref>`  
**Zone :** Golfe de Guinée, Abidjan et Pointe-Noire

## Résumé exécutif

La couche front-end est accessible et le code local est compilable. Les tests TypeScript, unitaires et le build passent. En revanche, l’intégration Supabase/NVIDIA n’est pas validée en production : les tables `public.positions` et `public.ais_positions` renvoient toutes deux HTTP 404, et l’Edge Function `nvidia-proxy` ne renvoie aucune réponse dans les délais testés.

**Conclusion : application partiellement fonctionnelle, non validée pour la production IA/AIS persistante.**

## Résultats des tests

| Composant | Résultat | Détail |
|---|---:|---|
| Page production | OK | HTTP 200, dashboard chargé |
| Serveur local | OK | HTTP 200 |
| TypeScript | OK | `pnpm check` réussi |
| Tests unitaires | OK | 10 fichiers, 17 tests réussis |
| Build production | OK | Vite + esbuild réussis |
| Modèle NVIDIA direct | OK | HTTP 200 avec `nvidia/nemotron-3.5-lightning-30b-a3b` |
| Rubriques NVIDIA directes | Partiel | Les 4 libellés sont présents, mais la réponse contient un raisonnement parasite et est tronquée dans le test court |
| `public.positions` | BLOQUÉ | HTTP 404 via REST |
| `public.ais_positions` | BLOQUÉ | HTTP 404 via REST |
| Edge Function OPTIONS | BLOQUÉ | Aucun retour après 20 secondes |
| Edge Function POST | BLOQUÉ | Aucun retour après 60 secondes, HTTP 000 côté curl |
| Bouton IA production | BLOQUÉ | Reste sur « Analyse en cours… » au-delà du délai attendu |
| Verify JWT | Vérifié | Le bouton est visuellement désactivé dans Supabase |

## Observations du dashboard production

Au moment du test :

- Page accessible et rendu marine/navy opérationnel.
- Un contact AIS live affiché : **FATA MORGANA**, MMSI `244180099`, source terrestre, position offshore.
- Abidjan : **0 contact AIS réel**.
- Pointe-Noire : **0 contact AIS réel**.
- S-AIS : **0 contact** et fournisseur non configuré.
- La section MyShipTracking affiche encore une capture datée du 18/09/2026 ; elle ne doit pas être considérée comme un flux live confirmé.

## Diagnostic technique

### 1. Incohérence de schéma / absence de table

Le code actuel lit :

```ts
supabase.from("ais_positions")
  .select("mmsi,latitude,longitude,sog,cog,src,provider,port,ts")
```

Les workers et le schéma local utilisent également `public.ais_positions`. Pourtant, les deux endpoints REST suivants répondent HTTP 404 dans le projet `<project-ref>` :

```text
/rest/v1/positions
/rest/v1/ais_positions
```

La migration n’a donc pas été exécutée dans le projet Supabase réellement utilisé par l’application.

### 2. Edge Function non répondante

La fonction déployée `nvidia-proxy` existe dans le dashboard, mais :

- `OPTIONS` ne renvoie pas les en-têtes CORS dans les 20 secondes ;
- `GET` et `HEAD` ne répondent pas dans les 12 secondes ;
- `POST` ne répond pas dans les 60 secondes ;
- le front-end reste en état « Analyse en cours… ».

Cela indique que la version en ligne ne correspond probablement pas à la source locale actuelle, ou qu’elle bloque dans le runtime avant de retourner l’erreur contrôlée.

### 3. NVIDIA NIM lui-même

L’appel direct vers NVIDIA NIM a réussi en HTTP 200 avec le modèle :

```text
nvidia/nemotron-3.5-lightning-30b-a3b
```

La clé NVIDIA côté serveur est présente dans l’environnement de test. Les quatre rubriques demandées ont été détectées dans la réponse directe :

- Synthèse
- Anomalies
- Congestion
- Actions recommandées

Cependant, le modèle a renvoyé un bloc de raisonnement en anglais et le texte était incomplet avec la limite courte utilisée. Le proxy doit donc demander une sortie stricte sans raisonnement exposé et vérifier la présence des quatre rubriques avant de répondre au front-end.

## Correctifs prioritaires

### A. Créer la table réellement utilisée par le code

Exécuter dans le SQL Editor du projet `<project-ref>` le fichier local :

```text
/home/ubuntu/marinetrack/supabase/init.sql
```

La table cible doit être `public.ais_positions` avec au minimum :

```text
id, mmsi, latitude, longitude, sog, cog, src, provider, port, ts, created_at
```

Puis vérifier :

```sql
select column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and table_name = 'ais_positions'
order by ordinal_position;

select count(*) as total from public.ais_positions;
```

Ne pas créer une seconde table `positions` sauf décision explicite de revenir à l’ancien contrat. Le code actuel, les workers et le proxy utilisent `ais_positions`.

### B. Tester l’écriture et la lecture après création

Utiliser le script existant :

```text
/home/ubuntu/marinetrack/supabase/test-position.sql
```

Le test doit insérer une ligne avec `provider = 'manual-test'`, lire cette ligne, puis la supprimer. Les écritures de production doivent rester réservées au rôle `service_role`.

### C. Redéployer réellement `nvidia-proxy`

Après création de `ais_positions`, redéployer la source locale :

```bash
cd /home/ubuntu/marinetrack
export SUPABASE_ACCESS_TOKEN='TOKEN_COMPLET_DANS_LE_TERMINAL_UNIQUEMENT'
npx supabase functions deploy nvidia-proxy \
  --project-ref <project-ref> \
  --workdir /home/ubuntu/marinetrack
```

Secrets à vérifier dans Supabase Functions Secrets :

```text
SUPABASE_URL
SUPABASE_SERVICE_ROLE_KEY
NVIDIA_NIM_API_KEY
NVIDIA_NIM_MODEL (optionnel ; fallback local déjà défini)
```

`Verify JWT` doit rester désactivé, puisque le proxy applique déjà son contrôle serveur et que le serveur de l’application appelle la fonction avec une clé serveur.

### D. Retester CORS et le POST

Après propagation :

```bash
curl -i -X OPTIONS \
  'https://<project-ref>.supabase.co/functions/v1/nvidia-proxy' \
  -H 'Origin: https://marinetrack-d4ejbwex.manus.space' \
  -H 'Access-Control-Request-Method: POST' \
  -H 'Access-Control-Request-Headers: authorization,apikey,content-type'
```

Puis :

```bash
curl -i -X POST \
  'https://<project-ref>.supabase.co/functions/v1/nvidia-proxy' \
  -H 'Authorization: Bearer CLE_SERVEUR' \
  -H 'apikey: CLE_SERVEUR' \
  -H 'Content-Type: application/json' \
  --data '{"question":"Analyse les risques AIS à Abidjan et Pointe-Noire."}'
```

Le résultat attendu est HTTP 200 avec :

```json
{
  "analysis": "...Synthèse... Anomalies... Congestion... Actions recommandées...",
  "model": "nvidia/nemotron-3.5-lightning-30b-a3b",
  "positionsCount": 0,
  "generatedAt": "..."
}
```

## Validation finale à obtenir

L’application pourra être déclarée validée lorsque les cinq conditions suivantes seront réunies :

1. `public.ais_positions` répond HTTP 200 via REST ;
2. une insertion `service_role` puis une lecture AIS réussissent ;
3. `OPTIONS nvidia-proxy` répond rapidement avec CORS ;
4. `POST nvidia-proxy` répond HTTP 200 avec les quatre rubriques ;
5. le bouton production remplace « Analyse en cours… » par le rapport IA.

**État actuel : conditions 1 à 5 non toutes réunies.**

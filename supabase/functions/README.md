# Edge Function `nvidia-proxy`

Cette fonction lit au maximum 10 positions récentes dans `public.positions`, réduit le contexte envoyé au modèle, puis appelle NVIDIA NIM via son endpoint OpenAI-compatible `/v1/chat/completions`.

## Secrets Supabase

À configurer dans le projet Supabase, jamais dans le frontend :

```bash
supabase secrets set \
  SUPABASE_URL="https://<project-ref>.supabase.co" \
  SUPABASE_SERVICE_ROLE_KEY="<service_role_key>" \
  NVIDIA_NIM_API_KEY="<nvidia_api_key>" \
  NVIDIA_NIM_MODEL="nvidia/nemotron-3.5-lightning-30b-a3b"
```

Optionnels :

```bash
supabase secrets set \
  NVIDIA_NIM_ENDPOINT="https://integrate.api.nvidia.com/v1/chat/completions" \
  NVIDIA_CONTEXT_LIMIT="10" \
  NVIDIA_MAX_TOKENS="420" \
  NVIDIA_PROXY_ALLOWED_ORIGIN="https://votre-domaine.example"
```

`NVIDIA_PROXY_ALLOWED_ORIGIN` doit être défini avec l’origine réelle en production ; la valeur `*` est seulement un fallback de développement.

## Déploiement

Depuis la racine du projet Supabase :

```bash
supabase functions deploy nvidia-proxy
```

Conserver la vérification JWT Supabase activée par défaut. Ne pas déployer cette fonction avec `--no-verify-jwt` sur une URL publique, sinon n’importe quel appelant pourrait consommer la clé NVIDIA.

## Appel

```bash
curl -X POST \
  "https://<project-ref>.supabase.co/functions/v1/nvidia-proxy" \
  -H "Authorization: Bearer <supabase-user-or-anon-jwt>" \
  -H "Content-Type: application/json" \
  -d '{"question":"Compare les risques de congestion à Abidjan et Pointe-Noire."}'
```

La fonction retourne `analysis`, `positionsCount`, `generatedAt`, `model` et, si NVIDIA le fournit, `usage`. Les lignes AIS brutes ne sont pas renvoyées au client.

## Protection des crédits

- contexte limité à 10 positions par défaut ;
- prompt utilisateur limité à 800 caractères ;
- température basse et sortie limitée à 420 tokens ;
- aucune clé NVIDIA ou clé service Supabase dans le navigateur ;
- les erreurs NVIDIA sont tronquées dans la réponse et les secrets ne sont jamais journalisés.


## Edge Function `fetch-all-ports-vessels` / AISHub

Cette fonction effectue **une seule requête BBOX** sur la région Afrique de l’Ouest, classe les contacts à moins de 35 NM du port le plus proche, puis écrit dans `public.ais_positions` et `public.navires`.

Secret requis, uniquement dans Supabase :

```bash
supabase secrets set AISHUB_USERNAME="<identifiant-ou-cle-fourni-par-AISHub>"
```

Déploiement :

```bash
supabase functions deploy fetch-all-ports-vessels
```

Appel manuel authentifié :

```bash
curl -X POST \
  "https://<project-ref>.supabase.co/functions/v1/fetch-all-ports-vessels" \
  -H "Authorization: Bearer <supabase-jwt>"
```

AISHub impose de ne pas interroger son service plus d’une fois par minute. La fonction ne doit donc pas être appelée pour chaque port ni à haute fréquence. Elle est prête pour une cadence de 5 minutes ou davantage, une fois `AISHUB_USERNAME` configuré.

Le fichier joint d’origine n’est pas utilisé tel quel : il ciblait `http://api.aishub.net`, attendait un ancien tableau `positions` et supposait une réponse `data[1]` sans normaliser les unités. La version adaptée utilise `https://data.aishub.net/ws.php`, `format=1`, valide MMSI/coordonnées, traite les valeurs AIS indisponibles et conserve les clés côté serveur.

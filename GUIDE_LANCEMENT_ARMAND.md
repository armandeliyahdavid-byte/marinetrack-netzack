# MarineTrack v4 — guide de lancement (relais direct, Supabase optionnel)

## Nouveauté v4 : vrais navires sans aucun compte
MarineTrack lit directement ton relais BESS public déjà déployé
(`https://bess-pelyr.armandeliyahdavid.workers.dev/`, Wingo + Pelyr).
- Aucun paramètre `refresh` n'est jamais envoyé : le relais sert son cache 6 h.
- Cache mémoire serveur 5 min : le navigateur peut interroger souvent sans
  marteler le relais.
- Résultat prouvé localement le 2026-12-17 : **116 navires réels,
  47 Abidjan + 69 Pointe-Noire**, sans Supabase, sans clé, sans compte.
- Supabase devient **optionnel** : historique, rapports IA, alertes archivées.
  Sans lui, carte, compteurs, tableaux et opérations ports fonctionnent.
- Compte de Madame : jamais touché, aucune URL codée en dur vers son projet.

Honnêteté crédits : lire le relais ne dépense rien tant que son cache est
valide. Quand le cache de 6 h expire, le relais le renouvelle à la première
visite selon sa règle normale (10 crédits), comme BESS MARINE aujourd'hui.
MarineTrack n'ajoute aucun renouvellement forcé.

## Lancer en local (ton PC)
```bash
npm install --legacy-peer-deps
npm run build
npm start            # http://localhost:3000 — navires réels immédiats
```
Aucune variable obligatoire. Optionnel : `BESS_RELAY_URL` si le relais change,
`PORT` fourni par l'hébergeur.

## Héberger (quand tu donnes le go)
Serveur Node : build `npm run build`, start `npm start`.
- Render Free : gratuit, s'endort après inactivité — bon test.
- Railway / petit VPS : toujours éveillé, quand ça devient pro.
Variables minimales : aucune. `BESS_RELAY_URL` déjà par défaut dans le code.

## Supabase optionnel (historique) — ton compte à toi uniquement
1. supabase.com > ton adresse > New project `marinetrack-bess` (Free).
2. SQL Editor > coller `supabase/INSTALL_ARMAND.sql` > Run (4 tables).
3. Project Settings > API Keys : Project URL -> `SUPABASE_URL`,
   clé secret/service_role -> `SUPABASE_SERVICE_ROLE_KEY` (serveur uniquement,
   jamais dans le navigateur, jamais dans le chat).
4. Premier remplissage : `npm run worker:bess-relay:once`
   (lit le relais, écrit dans TON Supabase, doublons ignorés).
5. Ingestion auto : cron 30 min sur la même commande.
Avec Supabase configuré, MarineTrack fusionne relais + historique :
par MMSI, la position la plus récente gagne. Si Supabase tombe,
le relais direct prend le relais, l'écran ne se vide pas.

## Vérification finale (ta capture = verdict)
1. Accueil = carte opérationnelle directe (simulation seulement via Monde).
2. Badge « RELAIS BESS · WINGO N NAVIRES », compteurs Abidjan/Pointe-Noire.
3. Tableau des navires visibles rempli, noms réels, âge des positions affiché
   honnêtement (cache relais 6 h : « Position ancienne » est normal).

## Sécurité — à faire avec Madame, pas sans elle
Les clés de l'archive d'origine (NVIDIA, Supabase service_role,
MyShipTracking, Mapbox, TiDB/git) ont circulé : à régénérer/révoquer par
leurs propriétaires, avec son accord pour les siennes. Ne jamais renvoyer
l'archive d'origine telle quelle. Aucune valeur de clé dans le chat.

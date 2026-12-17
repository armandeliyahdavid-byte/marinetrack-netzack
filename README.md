# MarineTrack v4 / BESS MARINE — tour de contrôle maritime

Suivi AIS Abidjan, Pointe-Noire et San-Pédro (Golfe de Guinée) pour le
shipchandling BESS : carte Leaflet/Mapbox, filtres par type, météo marine,
alertes CPA, rapports de risque IA (NVIDIA), fusion SAR/AIS (expérimental).

## Stack
React 19 + Vite (client), Express + tRPC (serveur), Drizzle/MySQL,
Supabase (positions AIS persistantes), workers d'ingestion AIS.

## Sources AIS
- **Wingo Marine + Pelyr en direct** via le relais BESS public
  (`server/bessRelay.ts`, cache relais 6 h + cache serveur 5 min, jamais
  de `?refresh=1`) : vrais navires Abidjan/Pointe-Noire **sans Supabase**
- Supabase optionnel (historique) : `workers/bess-relay-supabase.ts`
- AISstream (WebSocket), VesselAPI, Kpler, AISHub/Open Waters
- MyShipTracking : secondaire best-effort, scraping public, GPS non garanti

## Démarrage
```bash
npm install --legacy-peer-deps   # ou pnpm install
cp .env.example .env             # optionnel : sans .env, relais direct actif
npm run dev                      # développement
npm test                         # 54 tests
npm run build && npm start       # production (PORT)
npm run worker:bess-relay        # ingestion Wingo/Pelyr -> Supabase
```

## Déploiement
1. Supabase : exécuter `supabase/INSTALL_ARMAND.sql` (tout-en-un) dans TON projet
   Supabase uniquement — voir GUIDE_LANCEMENT_ARMAND.md écran par écran.
2. Hébergeur Node (Vercel/Railway/Render) : variables de `.env.example`,
   build `npm run build`, start `npm start`.
3. Worker d'ingestion : tâche planifiée toutes les 30 min
   (`npm run worker:bess-relay`), secrets côté serveur uniquement.
4. Ne jamais exposer `SUPABASE_SERVICE_ROLE_KEY` au navigateur.

## Sécurité
Aucun secret dans le dépôt. `.project-config.json` et `.env` sont ignorés
par Git. Toute clé ayant circulé dans une archive doit être régénérée.

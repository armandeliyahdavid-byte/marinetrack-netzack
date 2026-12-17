export const ENV = {
  appId: process.env.VITE_APP_ID ?? "",
  cookieSecret: process.env.JWT_SECRET ?? "",
  databaseUrl: process.env.DATABASE_URL ?? "",
  oAuthServerUrl: process.env.OAUTH_SERVER_URL ?? "",
  ownerOpenId: process.env.OWNER_OPEN_ID ?? "",
  isProduction: process.env.NODE_ENV === "production",
  forgeApiUrl: process.env.BUILT_IN_FORGE_API_URL ?? "",
  forgeApiKey: process.env.BUILT_IN_FORGE_API_KEY ?? "",
  // Server-only: never prefix with VITE_ and never import into client code.
  aisstreamApiKey: process.env.AISSTREAM_API_KEY ?? "",
  myshipTrackingApiKey: process.env.MYSHIPTRACKING_API_KEY ?? "",
  saisProvider: process.env.SAIS_PROVIDER ?? "Kpler",
  saisApiUrl: process.env.SAIS_API_URL ?? "https://api.kpler.com/v2/maritime/ais-latest",
  saisApiKey: process.env.SAIS_API_KEY ?? "",
  supabaseUrl: process.env.SUPABASE_URL ?? "",
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  // Relais BESS public (lecture seule, cache 6 h, jamais ?refresh=1).
  bessRelayUrl: process.env.BESS_RELAY_URL ?? "https://bess-pelyr.armandeliyahdavid.workers.dev/",
};

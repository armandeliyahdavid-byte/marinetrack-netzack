import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { loadSarDetections } from "./sarFusion";
import { getAisStreamStatus, getGlobalAisUpdates, getLivePortUpdates, getRecentAisFrames, getOffshorePredictions } from "./aisPortTracker";
import { getSupabasePositions } from "./supabasePositions";
import { configureMyshipApiKey, getMyshipConfigStatus, getMyshipLive } from "./myshipTracking";
import { protectedProcedure } from "./_core/trpc";
import { z } from "zod";
import { configureSaisProvider, getSaisConfigStatus, searchSais, SAIS_ZONES } from "./saisProvider";
import { NVIDIA_ADVANCED_MODEL, NVIDIA_PRODUCTION_MODEL, runNvidiaAnalysis } from "./nvidiaAnalysis";
import { acknowledgeMaritimeAlert, getRecentMaritimeAlerts } from "./maritimeAlerts";
import { refreshAishubVessels } from "./aishub";
import { getRiskReportsDashboard } from "./riskReports";
import { getAisVesselSummary } from "./aisVesselSummary";

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),
  sar: router({
    latest: publicProcedure.query(() => ({ detections: loadSarDetections(), source: "Sentinel-1", generatedAt: Date.now() })),
    status: publicProcedure.query(() => getAisStreamStatus()),
  }),
  portRegister: router({
    live: publicProcedure.query(() => ({ port: "Pointe-Noire", updatedAt: Date.now(), vessels: getLivePortUpdates(), source: "AISstream" as const })),
    myshipLive: publicProcedure.query(() => getMyshipLive()),
  }),
  settings: router({
    myshipStatus: protectedProcedure.query(() => getMyshipConfigStatus()),
    setMyshipApiKey: protectedProcedure.input(z.object({ apiKey: z.string().min(1).max(512) })).mutation(({ input }) => configureMyshipApiKey(input.apiKey)),
    saisStatus: protectedProcedure.query(() => getSaisConfigStatus()),
    setSaisConfig: protectedProcedure.input(z.object({ provider: z.string().min(1).max(100), apiUrl: z.string().url().max(500), apiKey: z.string().min(1).max(512) })).mutation(({ input }) => configureSaisProvider(input)),
  }),
  ais: router({
    global: publicProcedure.query(() => ({ updatedAt: Date.now(), vessels: getGlobalAisUpdates(), source: "AISstream" as const })),
    history: publicProcedure.query(() => ({ updatedAt: Date.now(), frames: getRecentAisFrames(), source: "AISstream" as const })),
    offshore: publicProcedure.query(() => ({ updatedAt: Date.now(), horizonMinutes: 30, predictions: getOffshorePredictions(30), source: "AISstream + trajectory estimate" as const })),
  }),
  supabase: router({
    positions: publicProcedure.query(() => getSupabasePositions()),
    vesselsSummary: publicProcedure.query(() => getAisVesselSummary()),
  }),
  aishub: router({
    refresh: protectedProcedure.mutation(() => refreshAishubVessels()),
  }),
  maritimeAlerts: router({
    recent: publicProcedure.query(() => getRecentMaritimeAlerts()),
    acknowledge: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(({ input }) => acknowledgeMaritimeAlert(input.id)),
  }),
  riskReports: router({
    dashboard: publicProcedure.query(() => getRiskReportsDashboard()),
  }),
  sais: router({
    zones: publicProcedure.query(() => SAIS_ZONES),
    search: publicProcedure.input(z.object({ zone: z.enum(["westAfrica", "abidjan", "pointeNoire", "sanPedro", "gulfOfGuinea"]) })).query(({ input }) => searchSais(input.zone)),
  }),
  ai: router({
    config: protectedProcedure.query(() => ({ productionModel: NVIDIA_PRODUCTION_MODEL, advancedModel: NVIDIA_ADVANCED_MODEL, advancedAvailable: Boolean(process.env.NVIDIA_MODEL_ADVANCED?.trim()), estimatedCost: "Non communiqué par NVIDIA pour ce compte — vérifier le tableau de bord avant activation." })),
    analyze: protectedProcedure.input(z.object({ question: z.string().max(800).optional(), model: z.enum([NVIDIA_PRODUCTION_MODEL, NVIDIA_ADVANCED_MODEL]).optional() })).mutation(({ input }) => runNvidiaAnalysis(input.question, input.model ?? NVIDIA_PRODUCTION_MODEL)),
  }),
});

export type AppRouter = typeof appRouter;

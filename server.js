import { callWorker } from './lib/workerBridge.js';
function withTimeout(promise, ms = 20000) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("Gemini API timeout after " + ms + "ms")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
import express from 'express';
import http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import cron from 'node-cron';
import { GoogleGenAI, Type } from '@google/genai';
import { createGmailDraft, saveNoteToDrive, isGoogleConfigured } from './google-connector.js';
import { isGmailConfigured, isGmailSendEnabled, getAuthUrl, exchangeCodeForTokens, sendGmailEmail } from "./gmail-sender.js";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT || 3000;
const MEMORY_FILE = path.join(__dirname, 'memory.json');
const QUEUE_FILE = path.join(__dirname, 'actions-queue.json');
const AUDIT_FILE = path.join(__dirname, 'audit-log.json');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

app.use(express.json());
app.use(express.static(__dirname));

// --- Persistance locale sécurisée ---
function readJSON(file, fallback) {
  try {
    if (!fs.existsSync(file)) {
      fs.writeFileSync(file, JSON.stringify(fallback, null, 2), 'utf-8');
      return fallback;
    }
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch (e) {
    console.error(`Erreur lecture ${file}:`, e.message);
    return fallback;
  }
}

function writeJSON(file, data) {
  try {
    fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf-8');
  } catch (e) {
    console.error(`Erreur écriture ${file}:`, e.message);
  }
}

function appendAudit(entry) {
  const logs = readJSON(AUDIT_FILE, []);
  logs.push({ timestamp: new Date().toISOString(), ...entry });
  writeJSON(AUDIT_FILE, logs.slice(-200));
}

let memoryData = readJSON(MEMORY_FILE, {
  user_name: "Alexandre",
  icp_sector: "B2B SaaS FinTech",
  last_action: "Initialisation v2 Cyber-Command"
});

let actionsQueue = readJSON(QUEUE_FILE, []);

// État Pause / Reprendre par persona
const personaPaused = {
  bess: false,
  jarvis: false,
  trading: false
};

// --- Diffusion WebSocket ---
function broadcast(payload) {
  const msg = JSON.stringify(payload);
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  });
}

// --- Configuration Gemini & Personas ---
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const PERSONAS = {
  bess: {
    name: "Bess Doudou",
    role: "Sales Companion & Stratège Pipeline",
    instruction: "Tu es Bess Doudou, compagne IA d'élite dédiée aux ventes. Chaleureuse, chirurgicale et proactive. Tu gères le CRM, les relances et la qualification ICP. Toute action externe (email, note Drive) doit être soumise via queue_followup_draft pour validation humaine."
  },
  jarvis: {
    name: "Jarvis",
    role: "Architecte Opérations & Data CRM",
    instruction: "Tu es Jarvis, assistant d'ingénierie commerciale et d'automatisation CRM. Précis, concis, orienté métriques, hygiène des données et intégrations techniques."
  },
  trading: {
    name: "Trading",
    role: "Analyste Signaux Marché & Expansion",
    instruction: "Tu es Trading, analyste de signaux d'achat et d'expansion de comptes. Focalisé sur la détection d'opportunités, le momentum marché et l'accélération du closing."
  }
};

const aiTools = [
  {
    name: "save_memory",
    description: "Sauvegarde ou met à jour une information clé dans la mémoire persistante.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        key: { type: Type.STRING, description: "Nom de la clé mémorielle" },
        value: { type: Type.STRING, description: "Contenu de l'information" }
      },
      required: ["key", "value"]
    }
  },
  {
    name: "queue_followup_draft",
    description: "Soumet un projet de relance commerciale ou note Drive Ã  la file de validation humaine.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        prospect: { type: Type.STRING, description: "Nom du prospect, email ou entreprise" },
        channel: { type: Type.STRING, description: "Canal : Email, LinkedIn ou CRM" },
        draftContent: { type: Type.STRING, description: "Contenu rédigé de la relance ou de la note" }
      },
      required: ["prospect", "channel", "draftContent"]
    }
  }
];

// --- Gestionnaire d'inférence (corrigé pour @google/genai) ---
async function handleUserPrompt(personaKey, userText) {
  const safePersona = PERSONAS[personaKey] ? personaKey : 'bess';
  if (personaPaused[safePersona]) {
    broadcast({
      type: 'ticker',
      message: `[${PERSONAS[safePersona].name}] En pause — reprenez le persona pour exécuter.`
    });
    return;
  }

  const persona = PERSONAS[safePersona];
  broadcast({ type: 'status_update', persona: safePersona, state: 'thinking', detail: 'Analyse et raisonnement...' });

  try {
    // Limiter la taille de la mémoire injectée pour la latence
    const compactMemory = JSON.stringify(memoryData).slice(0, 2000);
    const systemPrompt = `${persona.instruction}\n\nContexte mémoire actuel : ${compactMemory}`;

    const response = await withTimeout(ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: userText,
      config: {
        systemInstruction: systemPrompt,
        tools: [{ functionDeclarations: aiTools }]
      }
    }), 20000);

    broadcast({ type: 'status_update', persona: safePersona, state: 'running', detail: 'Traitement des outils...' });

    // CORRECTION CRITIQUE : functionCalls est une propriété (getter), pas une méthode ()
    const functionCalls = response.functionCalls || [];
    for (const call of functionCalls) {
      if (call.name === 'save_memory' && call.args?.key) {
        const { key, value } = call.args;
        memoryData[String(key)] = String(value ?? '');
        writeJSON(MEMORY_FILE, memoryData);
        appendAudit({ persona: safePersona, event: 'save_memory', key });
        broadcast({ type: 'memory_update', memory: memoryData });
        broadcast({ type: 'ticker', message: `[Mémoire] ${key} mis à jour` });
      } else if (call.name === 'queue_followup_draft' && call.args?.prospect) {
        const newAction = {
          id: 'act_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          persona: safePersona,
          prospect: String(call.args.prospect),
          channel: String(call.args.channel || 'Email'),
          draftContent: String(call.args.draftContent || ''),
          status: 'pending',
          externalRef: null,
          createdAt: new Date().toISOString()
        };
        actionsQueue.push(newAction);
        writeJSON(QUEUE_FILE, actionsQueue);
        appendAudit({ persona: safePersona, event: 'action_queued', actionId: newAction.id, channel: newAction.channel });
        broadcast({ type: 'queue_update', queue: actionsQueue });
        broadcast({ type: 'status_update', persona: safePersona, state: 'waiting_approval', detail: `Validation requise (${newAction.prospect})` });
        broadcast({ type: 'ticker', message: `[En attente] ${newAction.channel} pour ${newAction.prospect}` });
      }
    }

    const replyText = response.text || "Action enregistrée dans la file de validation.";
    broadcast({ type: 'chat_reply', persona: safePersona, text: replyText });
    broadcast({ type: 'status_update', persona: safePersona, state: 'idle', detail: 'En veille' });
  } catch (error) {
    console.error("Erreur Gemini:", error);
    appendAudit({ persona: safePersona, event: 'error', detail: error.message });
    broadcast({ type: 'chat_reply', persona: safePersona, text: `Erreur serveur : ${error.message}` });
    broadcast({ type: 'status_update', persona: safePersona, state: 'idle', detail: 'Erreur — Prêt' });
  }
}

// --- Planificateur Proactif (Cron lundi 8h) ---
cron.schedule('0 8 * * 1', () => {
  if (!personaPaused.bess) {
    broadcast({ type: 'ticker', message: "Routine Hebdo 8h : Audit de pipeline" });
    handleUserPrompt('bess', "Effectue l'audit de début de semaine : identifie les comptes à relancer et prépare les priorités de prospection.");
  }
});

// --- Endpoints REST de santé & audit ---
app.get('/', (_req, res) => res.sendFile(path.join(__dirname, 'bess-doudou-companion.html')));
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    googleConnected: isGoogleConfigured(),
    paused: personaPaused,
    queueSize: actionsQueue.length
  });
});

app.get('/api/audit', (_req, res) => {
  res.json(readJSON(AUDIT_FILE, []));
});

// --- Connexions WebSocket ---
wss.on('connection', (ws) => {
  ws.send(JSON.stringify({
    type: 'init',
    memory: memoryData,
    queue: actionsQueue,
    paused: personaPaused,
    googleConnected: isGoogleConfigured()
  }));

  ws.on('message', async (message) => {
    try {
      const data = JSON.parse(message);

      if (data.type === 'chat_input' && typeof data.text === 'string' && data.text.trim()) {
        await handleUserPrompt(data.persona || 'bess', data.text.trim());
      } else if (data.type === 'toggle_pause' && PERSONAS[data.persona]) {
        personaPaused[data.persona] = !personaPaused[data.persona];
        appendAudit({ persona: data.persona, event: personaPaused[data.persona] ? 'paused' : 'resumed' });
        broadcast({ type: 'pause_update', paused: personaPaused });
        broadcast({
          type: 'status_update',
          persona: data.persona,
          state: personaPaused[data.persona] ? 'paused' : 'idle',
          detail: personaPaused[data.persona] ? 'En pause' : 'Reprise active'
        });
      } else if (data.type === 'tool_update' && data.actionId && ['approve', 'reject'].includes(data.decision)) {
        const targetIndex = actionsQueue.findIndex(a => a.id === data.actionId);
        if (targetIndex === -1) return;

        const action = actionsQueue[targetIndex];
        // Idempotence : ne jamais ré-exécuter une action déjà traitée
        if (action.status !== 'pending') {
          broadcast({ type: 'ticker', message: `[Ignoré] Action ${action.id} déjà au statut ${action.status}` });
          return;
        }

        if (data.decision === 'reject') {
          action.status = 'rejected';
          action.updatedAt = new Date().toISOString();
          writeJSON(QUEUE_FILE, actionsQueue);
          appendAudit({ event: 'action_rejected', actionId: action.id });
          broadcast({ type: 'queue_update', queue: actionsQueue });
          broadcast({ type: 'ticker', message: `[Rejeté] ${action.prospect}` });
          return;
        }

        // Approbation + Exécution via Google Connector
        action.status = 'approved';
        if (isGoogleConfigured()) {
          try {
            if (action.channel.toLowerCase() === 'email') {
              if (action.status === 'executed' && action.externalRef && action.externalRef.startsWith('gmail:')) {
                broadcast({ type: 'ticker', message: `[Idempotent] Email déjà envoyé (${action.externalRef})` });
              } else if (!isGmailSendEnabled()) {
                action.externalRef = isGmailConfigured()
                  ? 'simulation_local (GMAIL_SEND_ENABLED=false)'
                  : 'simulation_local (OAuth2 non configuré)';
                broadcast({ type: 'ticker', message: `[HITL] Envoi Gmail bloqué (GMAIL_SEND_ENABLED=false) pour ${action.prospect}` });
              } else {
                const emailRegex = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
                const candidates = [
                  action.to,
                  action.email,
                  action.prospect,
                  action.channel,
                  action.draftContent,
                  process.env.GMAIL_TEST_TO
                ];
                let toAddr = '';
                for (const c of candidates) {
                  if (typeof c === 'string') {
                    const m = c.match(emailRegex);
                    if (m) { toAddr = m[0].trim(); break; }
                  }
                }
                if (!toAddr || !toAddr.includes('@')) {
                  throw new Error('Destinataire email manquant ou invalide (action.to / GMAIL_TEST_TO)');
                }
                const sent = await sendGmailEmail({
                  to: toAddr,
                  subject: action.subject || `Bess Doudou v2 — ${action.prospect || 'Suivi'}`,
                  body: action.draftContent || ''
                });
                action.status = 'executed';
                action.externalRef = `gmail:${sent.id}`;
                delete action.error;
                broadcast({ type: 'ticker', message: `[Gmail] Envoyé à ${toAddr} (${action.externalRef})` });
              }
            } else {
              const file = await saveNoteToDrive({
                title: `Note_${action.prospect.replace(/[^a-zA-Z0-9_-]/g, '_')}_${Date.now()}.txt`,
                content: action.draftContent
              });
              action.status = 'executed';
              action.externalRef = file.webViewLink || `drive_file:${file.id}`;
              broadcast({ type: 'ticker', message: `[Drive] Note sauvegardée : ${file.name}` });
            }
          } catch (err) {
            action.error = err.message;
            broadcast({ type: 'ticker', message: `[Erreur Google] ${err.message}` });
          }
        } else {
          action.externalRef = 'simulation_local (OAuth2 non configuré)';
          broadcast({ type: 'ticker', message: `[Approuvé en local] ${action.prospect} (Google OAuth2 absent)` });
        }

        action.updatedAt = new Date().toISOString();
        writeJSON(QUEUE_FILE, actionsQueue);
        appendAudit({ event: action.status, actionId: action.id, externalRef: action.externalRef });
        broadcast({ type: 'queue_update', queue: actionsQueue });
      } else if (data.type === 'add_memory' && data.key) {
        memoryData[String(data.key)] = String(data.value ?? '');
        writeJSON(MEMORY_FILE, memoryData);
        broadcast({ type: 'memory_update', memory: memoryData });
      } else if (data.type === 'delete_memory' && data.key) {
        delete memoryData[data.key];
        writeJSON(MEMORY_FILE, memoryData);
        broadcast({ type: 'memory_update', memory: memoryData });
      } else if (data.type === 'trigger_routine') {
        broadcast({ type: 'ticker', message: "[Simulation Routine Proactive déclenchée]" });
        await handleUserPrompt('bess', "Exécute la routine de révision du pipeline : propose une relance ciblée sur notre prospect clé.");
      }
    } catch (err) {
      console.error("Erreur message WS:", err.message);
    }
  });
});


// --- Google OAuth2 Gmail (local token bootstrap) ---
app.get("/api/auth/google/start", (req, res) => {
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET || !process.env.GOOGLE_REDIRECT_URI) {
    return res.status(400).json({ ok: false, error: "GOOGLE_OAUTH_ENV_MISSING" });
  }
  const url = getAuthUrl("bess-doudou-v2");
  return res.redirect(url);
});

app.get("/api/auth/google/callback", async (req, res) => {
  const { code, error } = req.query;
  if (error) return res.status(400).send(`OAuth error: ${String(error)}`);
  if (!code) return res.status(400).send("Missing OAuth code");

  try {
    const tokens = await exchangeCodeForTokens(String(code));
    if (tokens.refresh_token) {
      // Affiche une seule fois côté console pour copie manuelle dans .env
      console.log("[OAUTH] GOOGLE_REFRESH_TOKEN reçu (à copier dans .env, ne pas logger dans audit-log.json) :", tokens.refresh_token);
    }
    return res.type("text/plain; charset=utf-8").send(
      tokens.refresh_token
        ? "Connexion Google OAuth2 OK. Regarde la console PowerShell 1 pour copier GOOGLE_REFRESH_TOKEN dans .env, puis redémarre le serveur."
        : "Connexion OK, mais aucun refresh_token retourné (révoque l'accès dans ton compte Google puis réessaie /api/auth/google/start)."
    );
  } catch (err) {
    console.error("[OAUTH] Callback error:", err?.message || err);
    return res.status(500).send("Erreur lors de l'échange du code OAuth2.");
  }
});

// === PONT CLOUDFLARE WORKER (bess-doudou-as) ===
app.get("/api/worker/health", async (req, res) => {
  const result = await callWorker("/health", { method: "GET" });
  return res.status(result.ok ? 200 : 503).json({
    ok: result.ok,
    status: result.status,
    error: result.error,
    worker: result.data,
  });
});

app.post("/api/worker/ai", async (req, res) => {
  const { message, prompt, persona = "bess", messages, context } = req.body || {};
  const normalizedMessage = String(message ?? prompt ?? "").trim();
  const normalizedPrompt = String(prompt ?? message ?? "").trim();
  const normalizedMessages =
    Array.isArray(messages) && messages.length > 0
      ? messages
      : normalizedMessage
        ? [{ role: "user", content: normalizedMessage }]
        : undefined;

  const result = await callWorker("/api/ai", {
    method: "POST",
    body: {
      message: normalizedMessage,
      prompt: normalizedPrompt,
      persona,
      messages: normalizedMessages,
      context,
    },
  });

  if (result.ok) {
    return res.json({ ok: true, source: "cloudflare_worker", data: result.data });
  }
  return res.status(result.status || 502).json({
    ok: false,
    source: "cloudflare_worker_error",
    error: result.error,
    data: result.data,
  });
});

app.get("/api/worker/marine", async (req, res) => {
  const result = await callWorker("/api/marine", { method: "GET" });
  return res.status(result.ok ? 200 : 502).json({
    ok: result.ok,
    data: result.data,
    error: result.error,
  });
});

app.get("/api/worker/rapport", async (req, res) => {
  const result = await callWorker("/api/rapport", { method: "GET" });
  return res.status(result.ok ? 200 : 502).json({
    ok: result.ok,
    data: result.data,
    error: result.error,
  });
});

app.get("/api/worker/gmail-hitl/preview", async (req, res) => {
  const result = await callWorker("/api/gmail-hitl", { method: "GET" });
  return res.status(result.ok ? 200 : 502).json({
    ok: result.ok,
    readOnly: true,
    sendEnabled: process.env.GMAIL_SEND_ENABLED === "true",
    data: result.data,
  });
});
// === FIN PONT CLOUDFLARE WORKER ===
server.listen(PORT, () => {
  console.log(`Serveur Bess Doudou v2 actif sur http://localhost:${PORT}`);
});






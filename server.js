require("dotenv").config();

const path = require("path");
const { randomUUID } = require("crypto");
const express = require("express");
const cors = require("cors");
const OpenAI = require("openai");

const app = express();
const port = Number(process.env.PORT || 3000);

const MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";
const SYSTEM_PROMPT =
  process.env.SYSTEM_PROMPT ||
  "Eres un asistente para soporte por WhatsApp. Responde claro, breve y en español.";
const maxContextEnv = Number(process.env.MAX_CONTEXT_MESSAGES);
const inputCostEnv = Number(process.env.INPUT_COST_PER_MILLION);
const outputCostEnv = Number(process.env.OUTPUT_COST_PER_MILLION);

const MAX_CONTEXT_MESSAGES = Number.isFinite(maxContextEnv) ? Math.max(4, maxContextEnv) : 12;
const INPUT_COST_PER_MILLION = Number.isFinite(inputCostEnv) ? inputCostEnv : 0.15;
const OUTPUT_COST_PER_MILLION = Number.isFinite(outputCostEnv) ? outputCostEnv : 0.6;

const openai = process.env.OPENAI_API_KEY
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  : null;

const sessions = new Map();
const globalStats = {
  requests: 0,
  inputTokens: 0,
  outputTokens: 0,
  totalTokens: 0,
  totalUsd: 0,
};

app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

function sanitizeMessage(raw) {
  return String(raw || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1200);
}

function createUserPrompt(message, options = {}) {
  const safeMessage = sanitizeMessage(message);
  const customerName = sanitizeMessage(options.customerName || "");
  const businessType = sanitizeMessage(options.businessType || "");
  const channel = sanitizeMessage(options.channel || "WhatsApp");

  const lines = [];
  if (customerName) lines.push(`Nombre del cliente: ${customerName}`);
  if (businessType) lines.push(`Tipo de negocio: ${businessType}`);

  lines.push(`Canal: ${channel}`);
  lines.push("Mensaje del cliente:");
  lines.push(safeMessage);
  lines.push("");
  lines.push("Instrucciones de respuesta:");
  lines.push("- Responde en español con tono cercano y profesional.");
  lines.push("- Mantén la respuesta corta (1 a 4 líneas).");
  lines.push("- Si falta información, haz una sola pregunta de seguimiento.");

  return lines.join("\n");
}

function estimateCost(inputTokens, outputTokens) {
  const inputUsd = (inputTokens / 1_000_000) * INPUT_COST_PER_MILLION;
  const outputUsd = (outputTokens / 1_000_000) * OUTPUT_COST_PER_MILLION;

  return {
    inputUsd,
    outputUsd,
    totalUsd: inputUsd + outputUsd,
  };
}

function extractAssistantText(completion) {
  const content = completion?.choices?.[0]?.message?.content;

  if (typeof content === "string") {
    return content.trim();
  }

  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        return part?.text || "";
      })
      .join(" ")
      .trim();
  }

  return "";
}

function createSession() {
  return {
    messages: [{ role: "system", content: SYSTEM_PROMPT }],
    stats: {
      requests: 0,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      totalUsd: 0,
    },
    updatedAt: new Date().toISOString(),
  };
}

function getOrCreateSession(sessionId) {
  const id = sessionId || randomUUID();

  if (!sessions.has(id)) {
    sessions.set(id, createSession());
  }

  return { sessionId: id, session: sessions.get(id) };
}

function trimSessionContext(session) {
  if (session.messages.length <= MAX_CONTEXT_MESSAGES + 1) {
    return;
  }

  const systemMessage = session.messages[0];
  const latestMessages = session.messages.slice(-(MAX_CONTEXT_MESSAGES));
  session.messages = [systemMessage, ...latestMessages];
}

function applyStats(statsRef, inputTokens, outputTokens, usd) {
  statsRef.requests += 1;
  statsRef.inputTokens += inputTokens;
  statsRef.outputTokens += outputTokens;
  statsRef.totalTokens += inputTokens + outputTokens;
  statsRef.totalUsd += usd;
}

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    apiKeyLoaded: Boolean(process.env.OPENAI_API_KEY),
    model: MODEL,
    now: new Date().toISOString(),
  });
});

app.get("/api/costs", (_req, res) => {
  res.json({
    model: MODEL,
    pricing: {
      inputCostPerMillion: INPUT_COST_PER_MILLION,
      outputCostPerMillion: OUTPUT_COST_PER_MILLION,
    },
    totals: {
      ...globalStats,
      totalUsd: Number(globalStats.totalUsd.toFixed(8)),
    },
    activeSessions: sessions.size,
  });
});

app.post("/api/reset/:sessionId", (req, res) => {
  const { sessionId } = req.params;

  if (!sessions.has(sessionId)) {
    return res.status(404).json({ error: "Sesion no encontrada" });
  }

  sessions.delete(sessionId);

  return res.json({ ok: true, sessionId, deleted: true });
});

app.post("/api/chat", async (req, res) => {
  try {
    if (!openai) {
      return res.status(500).json({
        error: "OPENAI_API_KEY no configurada. Copia .env.example a .env y agrega tu clave.",
      });
    }

    const { sessionId, message, customerName, businessType, channel } = req.body || {};
    const safeMessage = sanitizeMessage(message);

    if (!safeMessage) {
      return res.status(400).json({ error: "El campo 'message' es obligatorio." });
    }

    const sessionState = getOrCreateSession(sessionId);
    const session = sessionState.session;

    const preparedPrompt = createUserPrompt(safeMessage, {
      customerName,
      businessType,
      channel,
    });

    session.messages.push({ role: "user", content: preparedPrompt });
    trimSessionContext(session);

    const completion = await openai.chat.completions.create({
      model: MODEL,
      messages: session.messages,
      temperature: 0.4,
    });

    const assistantText =
      extractAssistantText(completion) || "Lo siento, no pude generar respuesta en este momento.";

    session.messages.push({ role: "assistant", content: assistantText });
    trimSessionContext(session);

    const inputTokens = Number(completion?.usage?.prompt_tokens || 0);
    const outputTokens = Number(completion?.usage?.completion_tokens || 0);
    const totalTokens = Number(completion?.usage?.total_tokens || inputTokens + outputTokens);

    const cost = estimateCost(inputTokens, outputTokens);
    applyStats(session.stats, inputTokens, outputTokens, cost.totalUsd);
    applyStats(globalStats, inputTokens, outputTokens, cost.totalUsd);
    session.updatedAt = new Date().toISOString();

    return res.json({
      ok: true,
      sessionId: sessionState.sessionId,
      reply: assistantText,
      usage: {
        model: completion.model || MODEL,
        inputTokens,
        outputTokens,
        totalTokens,
      },
      cost: {
        inputUsd: Number(cost.inputUsd.toFixed(8)),
        outputUsd: Number(cost.outputUsd.toFixed(8)),
        totalUsd: Number(cost.totalUsd.toFixed(8)),
      },
      sessionStats: {
        requests: session.stats.requests,
        totalTokens: session.stats.totalTokens,
        totalUsd: Number(session.stats.totalUsd.toFixed(8)),
      },
    });
  } catch (error) {
    const status = Number(error?.status || 500);
    const details = error?.error?.message || error?.message || "Error desconocido";

    return res.status(status).json({
      error: "No se pudo procesar el mensaje.",
      details,
    });
  }
});

app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(port, () => {
  console.log(`Servidor listo en http://localhost:${port}`);
});

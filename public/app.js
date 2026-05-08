const chatEl = document.getElementById("chat");
const formEl = document.getElementById("chatForm");
const messageInputEl = document.getElementById("messageInput");
const resetBtnEl = document.getElementById("resetBtn");

const customerNameEl = document.getElementById("customerName");
const businessTypeEl = document.getElementById("businessType");
const httpClientEl = document.getElementById("httpClient");
const sessionIdEl = document.getElementById("sessionId");
const apiHealthEl = document.getElementById("apiHealth");

const inputTokensEl = document.getElementById("inputTokens");
const outputTokensEl = document.getElementById("outputTokens");
const totalTokensEl = document.getElementById("totalTokens");
const sessionCostEl = document.getElementById("sessionCost");

let sessionId = null;
let sessionCost = 0;

let totalInputTokens = 0;
let totalOutputTokens = 0;
let totalTokens = 0;

function appendMessage(text, role = "bot") {
  const bubble = document.createElement("article");
  bubble.className = `bubble ${role}`;
  bubble.textContent = text;
  chatEl.appendChild(bubble);
  chatEl.scrollTop = chatEl.scrollHeight;
}

function setLoading(isLoading) {
  const sendBtn = document.getElementById("sendBtn");
  sendBtn.disabled = isLoading;
  sendBtn.textContent = isLoading ? "Enviando..." : "Enviar";
}

function renderMetrics() {
  inputTokensEl.textContent = String(totalInputTokens);
  outputTokensEl.textContent = String(totalOutputTokens);
  totalTokensEl.textContent = String(totalTokens);
  sessionCostEl.textContent = sessionCost.toFixed(8);
}

function setSession(nextSessionId) {
  sessionId = nextSessionId || null;
  sessionIdEl.textContent = sessionId || "(nuevo)";
}

async function sendWithFetch(payload) {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data?.details || data?.error || "Error HTTP");
  }

  return data;
}

async function sendWithAxios(payload) {
  const response = await axios.post("/api/chat", payload, {
    headers: { "Content-Type": "application/json" },
  });

  return response.data;
}

async function checkHealth() {
  try {
    const r = await fetch("/api/health");
    const data = await r.json();
    apiHealthEl.textContent = data.ok ? `OK (${data.model})` : "Error";
  } catch (_error) {
    apiHealthEl.textContent = "No disponible";
  }
}

function buildPayload(message) {
  return {
    sessionId,
    message,
    customerName: customerNameEl.value.trim(),
    businessType: businessTypeEl.value.trim(),
    channel: "WhatsApp Web",
  };
}

formEl.addEventListener("submit", async (event) => {
  event.preventDefault();

  const message = messageInputEl.value.trim();
  if (!message) return;

  appendMessage(message, "user");
  messageInputEl.value = "";
  setLoading(true);

  try {
    const payload = buildPayload(message);
    const client = httpClientEl.value;
    const data = client === "axios" ? await sendWithAxios(payload) : await sendWithFetch(payload);

    appendMessage(data.reply, "bot");

    setSession(data.sessionId);

    totalInputTokens += Number(data?.usage?.inputTokens || 0);
    totalOutputTokens += Number(data?.usage?.outputTokens || 0);
    totalTokens += Number(data?.usage?.totalTokens || 0);
    sessionCost += Number(data?.cost?.totalUsd || 0);

    renderMetrics();
  } catch (error) {
    appendMessage(`Error: ${error.message}`, "bot");
  } finally {
    setLoading(false);
  }
});

resetBtnEl.addEventListener("click", async () => {
  if (!sessionId) {
    appendMessage("No hay sesión activa para reiniciar.", "bot");
    return;
  }

  try {
    await fetch(`/api/reset/${encodeURIComponent(sessionId)}`, { method: "POST" });
    setSession(null);

    totalInputTokens = 0;
    totalOutputTokens = 0;
    totalTokens = 0;
    sessionCost = 0;
    renderMetrics();

    appendMessage("Sesión reiniciada. Podemos empezar de nuevo.", "bot");
  } catch (_error) {
    appendMessage("No se pudo reiniciar la sesión.", "bot");
  }
});

appendMessage(
  "Hola, soy tu chatbot demo. Escríbeme como cliente de WhatsApp y te responderé usando OpenAI.",
  "bot"
);
checkHealth();
renderMetrics();
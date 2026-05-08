# ChatBot WhatsApp Demo (Web + Node + OpenAI)

Demo de chatbot estilo WhatsApp Web con:

- Frontend: `HTML/CSS/JS`
- Backend: `Node.js + Express`
- IA: `OpenAI API`
- Técnicas usadas: `APIs REST`, `Fetch/Axios`, `JSON`, `manejo de prompts`, `estimación de costos/tokens`

## 1) Requisitos

- Node.js 18+
- Clave de OpenAI API

## 2) Instalación

```bash
npm install
copy .env.example .env
```

Edita `.env` y coloca tu clave real en `OPENAI_API_KEY`.

## 3) Ejecutar

```bash
npm run start
```

Abre:

- `http://localhost:3000`

## 4) Endpoints REST

### `GET /api/health`
Estado del backend y modelo en uso.

### `POST /api/chat`
Envía un mensaje al bot.

Body JSON ejemplo:

```json
{
  "sessionId": "optional-uuid",
  "message": "Hola, quiero comprar 2 playeras",
  "customerName": "Andrea",
  "businessType": "Tienda de ropa",
  "channel": "WhatsApp Web"
}
```

Respuesta JSON ejemplo:

```json
{
  "ok": true,
  "sessionId": "uuid",
  "reply": "¡Claro! Te ayudo con eso...",
  "usage": {
    "model": "gpt-4o-mini",
    "inputTokens": 120,
    "outputTokens": 38,
    "totalTokens": 158
  },
  "cost": {
    "inputUsd": 0.000018,
    "outputUsd": 0.0000228,
    "totalUsd": 0.0000408
  }
}
```

### `GET /api/costs`
Muestra acumulado global de tokens y costo estimado.

### `POST /api/reset/:sessionId`
Elimina la sesión para reiniciar contexto del chat.

## 5) Manejo de prompts

- `SYSTEM_PROMPT` en `.env` define el comportamiento global del asistente.
- Cada mensaje de usuario se transforma con contexto útil (nombre cliente, tipo de negocio, canal).
- Se limita historial con `MAX_CONTEXT_MESSAGES` para controlar consumo de tokens.

## 6) Costos y tokens

- Se toman `prompt_tokens` y `completion_tokens` desde la respuesta de OpenAI.
- El costo estimado usa:
  - `INPUT_COST_PER_MILLION`
  - `OUTPUT_COST_PER_MILLION`
- Puedes ajustar precios en `.env` según el modelo que uses.

## 7) Frontend (Fetch/Axios)

En la UI puedes elegir cómo llamar el backend:

- `fetch`
- `axios`

Ambos envían JSON a `POST /api/chat`.

## 8) Nota de demo

Esta implementación guarda sesiones en memoria para simplicidad de demo. Para producción se recomienda usar base de datos, auth y webhooks reales de WhatsApp (Meta Cloud API o Twilio).
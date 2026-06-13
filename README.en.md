# OpenCode LLM Anonymous API Proxy Gateway

> No API Key, No Login, DeepSeek Dual-Track Adapter Built-in

## 📋 Overview

This proxy gateway sits between the **OpenCode AI Platform** and your local AI client (Continue.dev, OpenCode CLI, etc.), providing:

- **Anonymous & Keyless Access** — No API Key required, automatically uses `Bearer public` credentials
- **DeepSeek Dual-Track Adapter** — Automatically intercepts DeepSeek's non-standard XML tool calls and translates them into standard OpenAI `tool_calls` format
- **Zero Configuration** — Install dependencies and start; auto-detects proxy environment
- **Traffic Transparency** — Full console logging, real-time tracking of every request lifecycle
- **Large Context Capacity** — 100MB request body limit ensures large payloads never overflow

## ✨ Features

| Feature | Description |
|---------|-------------|
| 🔑 **Anonymous Access** | Auto-generates random session IDs, project IDs, and IPs for privacy |
| 🔄 **Streaming Support** | Full SSE streaming for real-time AI response push |
| ⚡ **DeepSeek XML Interception** | Detects and intercepts non-standard tool call tags, translates to standard frames |
| 🛡 **Code Block Immunity** | Smart Markdown code block detection prevents false interception |
| 🧠 **Reasoning Passthrough** | DeepSeek `reasoning_content` passes through untouched |
| 🌐 **Proxy Auto-Detect** | Automatically picks up `HTTP_PROXY` / `HTTPS_PROXY` environment variables |
| 📊 **Swagger Docs** | Built-in interactive API documentation at `/swagger` |
| ❤️ **Health Check** | `/health` endpoint for real-time service monitoring |
| 🎯 **Model Whitelist** | Filters out paid models, only returns available free ones |

## 🚀 Quick Start

### Prerequisites

- [Node.js](https://nodejs.org/) >= 18

### Install & Run

```bash
# 1. Clone or enter the project directory
cd opencode-llm

# 2. Install dependencies
npm install

# 3. Create environment file (optional)
cp .env.example .env
# Edit .env to set port, etc. (not required, defaults to 3000)

# 4. Start the server
node index.js
```

On successful startup:

```
====================================================================
  【500+ Lines · Full Elastic DeepSeek Dual-Track Adapter】Online!
  · Local Service     : http://localhost:3000
  · Upstream Endpoint : https://opencode.ai/zen/v1
  · Health Check      : http://localhost:3000/health
  · Native Tools      : 100% Passthrough — agents read/write local projects freely!
  · Code Scrambling   : Injected. Use this proxy to refactor and read its own code!
====================================================================
```

### Integrate with Continue.dev

Add to your Continue `config.json`:

```json
{
  "models": [
    {
      "title": "OpenCode Anonymous",
      "provider": "openai",
      "model": "gpt-5-nano",
      "apiBase": "http://localhost:3000",
      "apiKey": "any-value"
    }
  ]
}
```

> ⚠️ No actual API Key is required — any value works. The proxy automatically uses `Bearer public`.

## 🔧 Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | Service port |
| `HTTP_PROXY` | - | HTTP proxy URL (e.g. `http://127.0.0.1:7890`) |
| `HTTPS_PROXY` | - | HTTPS proxy URL |

## 📡 API Endpoints

All endpoints are compatible with the OpenAI API format.

### `GET /v1/models`
List available anonymous models (automatically filtered to free models only).

### `POST /v1/chat/completions`
Chat completion endpoint. Supports `stream: true/false`.

### `GET /health`
Health check endpoint.

### `GET /swagger`
Built-in Swagger UI interactive documentation.

## 🧠 How It Works

```
┌──────────────┐    Request    ┌────────────────────┐    Proxy     ┌───────────────┐
│  AI Client   │ ────────────→ │  OpenCode Gateway   │ ──────────→ │  OpenCode AI  │
│ (Continue...)│ ←──────────── │  (localhost:3000)   │ ←────────── │  (Cloud API)  │
└──────────────┘   Response    └────────────────────┘   Response   └───────────────┘
```

**DeepSeek Dual-Track Adapter Flow:**

1. Client sends a standard OpenAI-format request
2. The proxy forwards the request to the OpenCode cloud upstream
3. The upstream returns a streaming response (may contain standard `tool_calls` or DeepSeek's non-standard XML format)
4. The proxy parses the stream in real-time:
   - **Track A** — Native standard `tool_calls`: passthrough directly
   - **Track B** — DeepSeek XML tags: intercept and translate to standard `tool_calls` frames
   - **Code Block Immunity** — Detects Markdown code blocks and enters passthrough mode
5. The client receives a standard OpenAI-format response, unaware of the underlying differences

## 📄 Project Structure

```
opencode-llm/
├── index.js          # Main server entry (500+ lines of core logic)
├── swagger.js        # Swagger/OpenAPI document definition
├── package.json      # Dependencies and metadata
├── README.md         # Chinese documentation
└── README.en.md      # English documentation
```

## 📝 License

ISC

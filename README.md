# Local Humanizer

A zero-dependency, offline, deterministic text humanizer and pattern disruptor built with Node.js. It uses decoupled JSON rule dictionaries, placeholder masking, repetition-blocking memory buffers, and a modern dark/light web UI.

## Features

- **Zero LLM / 100% Offline:** Deterministic regex and rule-based pipeline running locally in milliseconds.
- **Decoupled JSON Rules (`rules/`):** Easily extend synonyms, phrases, discourse markers, determiners, hedges, transitions, appositives, and protected terms without touching code.
- **Format & Term Safety:** Masks URLs, LaTeX commands, inline/display math (`$...$`), and custom protected terms during transformation.
- **Local REST API:**
  - `GET /v1/health` — Server readiness check
  - `GET /v1/rules` — Loaded rule counts
  - `POST /v1/analyze` — Word count, burstiness, `zlib` entropy, and AI-cliché scan
  - `POST /v1/humanize` — Full multi-stage rewrite with telemetry and 5-gram overlap audit
- **Modern Web UI (`public/`):** Dark/light theme toggle, Clean/Diff view, Zero-Expansion preset, live cURL preview, file upload (`.txt`, `.md`, `.tex`, `.py`), copy, and download.

## Quick Start

Requires **Node.js 18+**. No `npm install` needed.

```bash
node server.js
```

Then open `http://127.0.0.1:3000` in your browser.

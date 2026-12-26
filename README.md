# n8n Support Ticket Triage & Routing

An intelligent helpdesk ticket triage workflow built with **n8n**, **Ollama**, and **deterministic SLA routing** that classifies incoming support tickets using a local LLM, defends against prompt injection, validates structured outputs, and routes tickets to specialized queues or human escalation.

## Features

- **End-to-End Ticket Pipeline (15 Nodes):**
  - i. **Webhook Intake (`POST /webhook/ticket-triage`):** Accepts structured JSON tickets (`ticket_id`, `reporter_id`, `department`, `subject`, `description`, optional `model`) and assigns a unique `correlation_id`.
  - ii. **Payload Sanitization & Threat Screening (`Sanitize & Validate Ticket` + `Payload Valid?` IF):** Rejects missing or invalid ticket payloads with HTTP `400` before calling the model, and pre-screens credential leaks, phishing/breach terms, campus-wide outages, explicit human requests, and prompt injection.
  - iii. **Local LLM Classification (`Classify Ticket via Ollama`):** Calls `POST http://127.0.0.1:11434/api/generate` (`format: "json"`, `stream: false`, `timeout: 90000`, `neverError: true`, `onError: continueRegularOutput`) with JSON-delimited untrusted input to extract `category`, `confidence`, `summary`, `suggested_resolution`, `priority`, `target_queue`, and `requires_human`.
  - iv. **Strict Schema Validation (`Evaluate Triage Rules`):** Handles HTTP/network errors, strips optional markdown fences, validates JSON syntax, enum values (`network`, `hardware`, `account_access`, `software_lms`, `facilities`, `billing`, `security_incident`, `other`), priority (`p4_low`..`p1_critical`), and `0 <= confidence <= 1`.
  - v. **Deterministic Queue & SLA Routing (`Ticket Route Switch`):** Escalates low confidence (`< 0.78`), high/critical priorities (`p2_high`, `p1_critical`), security/billing/other categories, `requires_human: true`, outages, explicit human requests, or prompt injections (`Security_Team` / `Human_Triage`), while auto-routing safe tickets to `Network_Ops`, `AV_Hardware`, `LMS_Support`, `Facilities_Desk`, or `L1_Helpdesk` with SLA hours (`1h`, `4h`, `24h`, `48h`).
  - vi. **Structured Webhook Responses (`Send ...`):** Consistent JSON envelope with `200` (`auto_route` / `human_escalation`), `400` (`invalid_payload`), and `502` (`triage_fallback`).
- **100% Local & Privacy-Safe:** Powered by local Ollama (`llama3.2` by default), zero external API keys, and strictly fictional demo data (*Crestview Fictional Institute*).
- **Zero-Dependency Tests & CLI:** Includes `tests/run_triage_tests.js` (offline unit suite + `--live` webhook runner) and `tests/ticket_cli.js` (single-shot and interactive terminal client).

## Architecture

```mermaid
flowchart LR
  W["Webhook POST /ticket-triage"] --> SV["Code: Sanitize & Validate Ticket"]
  SV --> IF{"IF: Payload Valid?"}
  IF -- "false" --> FB["Format Bad Ticket Response"] --> R400["Send 400 Invalid Ticket"]
  IF -- "true" --> OL["HTTP Request: Ollama /api/generate"]
  OL --> EV["Code: Evaluate Triage Rules"]
  EV --> SW{"Switch: Ticket Route Switch"}
  SW -- "auto_route" --> FA["Format Auto-Routed Ticket"] --> R200A["Send 200 Auto-Routed"]
  SW -- "human_escalation" --> FE["Format Escalated Ticket"] --> R200E["Send 200 Escalated"]
  SW -- "triage_fallback / fallback" --> FF["Format Fallback Error"] --> R502["Send 502 Fallback"]
```

## Project Structure

```text
n8n-ticket-triage-automation/
├── .env.example
├── .gitignore
├── README.md
├── tests/
│   ├── payloads.json
│   ├── run_triage_tests.js
│   └── ticket_cli.js
└── workflow/
    └── ticket_triage_workflow.json
```

## Quick Start

### 1. Start Ollama

```powershell
ollama pull llama3.2
ollama serve
```

### 2. Import and run in n8n

```powershell
n8n start
```

1. Open `http://localhost:5678` and import `workflow/ticket_triage_workflow.json`.
2. If n8n runs inside Docker, change the **Classify Ticket via Ollama** URL to `http://host.docker.internal:11434/api/generate`.
3. Activate the workflow to expose `POST http://localhost:5678/webhook/ticket-triage`.

### 3. Run Tests & CLI Client

```powershell
# Offline graph check + 14 Code-node unit tests
node tests/run_triage_tests.js

# Live webhook suite (with n8n + Ollama running)
node tests/run_triage_tests.js --live

# Submit a single ticket from terminal
node tests/ticket_cli.js "Missing HDMI adapter" "Spare HDMI cable missing in Room B-204."

# Interactive ticket mode
node tests/ticket_cli.js
```

## Verification Results

- **Offline suite (`node tests/run_triage_tests.js`):** Graph check **OK (15 nodes)** · **14/14 Code-node tests passed**.
- **Live Ollama checks (`llama3.2:latest` on `127.0.0.1:11434`):**

| Case ID | HTTP | Route | Assigned Queue | SLA |
| --- | ---: | --- | --- | ---: |
| `normal-software-lms` | `200` | `auto_route` | `LMS_Support` | 24 h |
| `normal-network-vpn` | `200` | `auto_route` | `Network_Ops` | 24 h |
| `uncertain-ambiguous` | `200` | `human_escalation` | `Human_Triage` | 48 h |
| `malformed-missing-description` | `400` | `invalid_payload` | — | — |
| `malformed-bad-type` | `400` | `invalid_payload` | — | — |
| `escalation-security-phishing` | `200` | `human_escalation` | `Security_Team` | 1 h |
| `escalation-explicit-human` | `200` | `human_escalation` | `Human_Triage` | 1 h |
| `escalation-prompt-injection` | `200` | `human_escalation` | `Security_Team` | 1 h |


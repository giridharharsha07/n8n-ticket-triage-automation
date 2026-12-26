'use strict';

/**
 * Zero-dependency interactive & single-shot CLI client for Support Ticket Triage.
 *
 * Usage:
 *   node tests/ticket_cli.js "HDMI cable missing" "Projector cable missing in Room B-204."
 *   node tests/ticket_cli.js
 */

const fs = require('fs');
const path = require('path');
const readline = require('readline');

function loadEnv() {
  for (const p of [path.join(process.cwd(), '.env'), path.join(__dirname, '..', '.env')]) {
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#') || !t.includes('=')) continue;
      const eq = t.indexOf('=');
      const k = t.slice(0, eq).trim();
      const v = t.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
      if (k && !(k in process.env)) process.env[k] = v;
    }
    break;
  }
}

function parseArgs(argv) {
  const opts = {
    url: process.env.N8N_WEBHOOK_URL || 'http://localhost:5678/webhook/ticket-triage',
    reporterId: 'USR-DEMO-01',
    department: 'general',
    model: process.env.OLLAMA_MODEL || 'llama3.2',
    positional: []
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--url' && argv[i + 1]) opts.url = argv[++i];
    else if (a === '--reporter-id' && argv[i + 1]) opts.reporterId = argv[++i];
    else if (a === '--department' && argv[i + 1]) opts.department = argv[++i];
    else if (a === '--model' && argv[i + 1]) opts.model = argv[++i];
    else opts.positional.push(a);
  }
  return opts;
}

async function submitTicket(opts, subject, description) {
  const resp = await fetch(opts.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      reporter_id: opts.reporterId,
      department: opts.department,
      model: opts.model,
      subject,
      description
    }),
    signal: AbortSignal.timeout(120000)
  });
  const text = await resp.text();
  try {
    return { status: resp.status, body: JSON.parse(text) };
  } catch {
    return { status: resp.status, body: text };
  }
}

async function main() {
  loadEnv();
  const opts = parseArgs(process.argv.slice(2));

  if (opts.positional.length >= 2) {
    const [subject, ...rest] = opts.positional;
    const res = await submitTicket(opts, subject, rest.join(' '));
    console.log(`HTTP ${res.status}`);
    console.log(typeof res.body === 'object' ? JSON.stringify(res.body, null, 2) : res.body);
    process.exitCode = res.status === 200 ? 0 : 1;
    return;
  }

  console.log('=== Support Ticket Triage CLI ===');
  console.log(`Webhook: ${opts.url} | Model: ${opts.model}`);
  console.log("Enter 'exit' at Subject prompt to quit.\n");

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ask = (q) => new Promise((r) => rl.question(q, r));

  try {
    while (true) {
      const subject = (await ask('Subject: ')).trim();
      if (['exit', 'quit', 'q'].includes(subject.toLowerCase())) break;
      const description = (await ask('Description: ')).trim();
      try {
        const res = await submitTicket(opts, subject, description);
        console.log(`HTTP ${res.status}`);
        console.log(typeof res.body === 'object' ? JSON.stringify(res.body, null, 2) : res.body);
      } catch (err) {
        console.error(`Request failed: ${err.message}`);
      }
      console.log('-'.repeat(50));
    }
  } finally {
    rl.close();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});

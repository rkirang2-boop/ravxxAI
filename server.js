/**
 * Tiny local server for ravxxAI.
 * - Serves the static frontend files
 * - Provides POST /api/chat which calls Gemini using the key from .env
 *
 * No external dependencies required.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const https = require('https');

const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0';
const ROOT = __dirname;

// -----------------------------
// Load .env (simple parser)
// -----------------------------
function loadEnvFile() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    // Remove optional surrounding quotes
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}
loadEnvFile();

const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim();
const DEFAULT_MODEL = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
const APP_PASSWORD = (process.env.APP_PASSWORD || '').trim();
const DEFAULT_FALLBACK_MODELS = 'gemini-3.6-flash,gemini-3.1-flash-lite,gemini-3.8-flash';

// -----------------------------
// Helpers
// -----------------------------
function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readBody(req, limitBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limitBytes) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function contentTypeFor(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const map = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.ico': 'image/x-icon',
    '.txt': 'text/plain; charset=utf-8'
  };
  return map[ext] || 'application/octet-stream';
}

function safeFilePath(urlPath) {
  const clean = decodeURIComponent((urlPath || '/').split('?')[0].split('#')[0]);
  let rel = clean === '/' ? '/index.html' : clean;
  // prevent path traversal
  const normalized = path.normalize(rel).replace(/^([.][.][/\\])+/, '');
  const full = path.join(ROOT, normalized);
  if (!full.startsWith(ROOT)) return null;
  return full;
}

// -----------------------------
// Gemini API call
// -----------------------------
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseModelList(value) {
  return String(value || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
}

function buildModelCandidates(requestedModel) {
  const primary = String(requestedModel || DEFAULT_MODEL || 'gemini-3.5-flash-lite').trim() || 'gemini-3.5-flash-lite';
  const fallbackEnv = (process.env.GEMINI_FALLBACK_MODELS || '').trim();
  const fallbackRaw = fallbackEnv ? fallbackEnv : DEFAULT_FALLBACK_MODELS;
  const candidates = [primary, ...parseModelList(fallbackRaw)];
  const seen = new Set();
  const out = [];
  for (const m of candidates) {
    const name = String(m || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out.length ? out : [primary];
}

function isFallbackEligibleError(err) {
  if (!err) return false;
  if (err.name === 'AbortError') return false;
  if (err.isTimeout || err.isNetworkError) return true;
  const status = Number(err.status);
  return [429, 503, 500, 502, 504, 404].includes(status);
}

function describeErrorStatus(err) {
  if (!err) return 'unknown error';
  if (err.isTimeout) return 'timeout';
  if (err.isNetworkError) return 'network error';
  if (err.status) return `HTTP ${err.status}`;
  return 'unknown error';
}

function callGeminiOnce({ messages, model, temperature, systemPrompt }) {
  return new Promise((resolve, reject) => {
    if (!GEMINI_API_KEY) {
      reject(new Error('Missing GEMINI_API_KEY. Add it to your .env file (see .env.example).'));
      return;
    }

    const modelName = (model || DEFAULT_MODEL || 'gemini-3.5-flash-lite').trim();
    const apiPath = `/v1beta/models/${encodeURIComponent(modelName)}:generateContent`;

    // Convert OpenAI-style messages to Gemini contents.
    // Gemini roles: "user" and "model".
    const contents = [];
    for (const msg of (messages || [])) {
      if (!msg || typeof msg.content !== 'string') continue;
      const role = msg.role === 'assistant' ? 'model' : (msg.role === 'user' ? 'user' : null);
      if (!role) continue; // skip system messages here; handled separately
      const text = msg.content.trim();
      if (!text) continue;
      contents.push({
        role,
        parts: [{ text: msg.content }]
      });
    }

    if (contents.length === 0) {
      reject(new Error('No messages to send.'));
      return;
    }

    const payload = {
      contents,
      generationConfig: {
        temperature: typeof temperature === 'number' ? temperature : 0.7
      }
    };

    const sys = (systemPrompt || '').trim();
    if (sys) {
      payload.systemInstruction = {
        parts: [{ text: sys }]
      };
    }

    const body = JSON.stringify(payload);

    const options = {
      hostname: 'generativelanguage.googleapis.com',
      path: apiPath,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        'x-goog-api-key': GEMINI_API_KEY
      }
    };

    const req = https.request(options, (apiRes) => {
      let data = '';
      apiRes.on('data', (chunk) => { data += chunk; });
      apiRes.on('end', () => {
        let parsed = null;
        try { parsed = JSON.parse(data); } catch (e) { /* ignore */ }

        if (apiRes.statusCode < 200 || apiRes.statusCode >= 300) {
          const msg =
            (parsed && parsed.error && parsed.error.message) ||
            (typeof data === 'string' && data.slice(0, 300)) ||
            `Gemini API error (HTTP ${apiRes.statusCode})`;
          const err = new Error(msg);
          err.status = apiRes.statusCode;
          // Do not attach parsed details that may contain sensitive request echoes; keep minimal.
          reject(err);
          return;
        }

        const text = extractGeminiText(parsed);
        if (!text) {
          const err = new Error('Gemini returned an empty response. Try a different model or prompt.');
          err.status = 502; // treat as bad upstream response; eligible for fallback
          reject(err);
          return;
        }
        resolve(text);
      });
    });

    req.on('error', (err) => {
      // If we destroyed it due to timeout, preserve the timeout flag.
      if (err && err.isTimeout) {
        reject(err);
        return;
      }
      if (err && err.name === 'AbortError') {
        reject(err);
        return;
      }
      const netErr = new Error('Could not reach Gemini API: ' + (err && err.message ? err.message : 'network error'));
      netErr.isNetworkError = true;
      reject(netErr);
    });

    req.setTimeout(60000, () => {
      const timeoutErr = new Error('Gemini API request timed out.');
      timeoutErr.isTimeout = true;
      req.destroy(timeoutErr);
    });

    req.write(body);
    req.end();
  });
}

async function callGemini({ messages, model, temperature, systemPrompt }) {
  const candidates = buildModelCandidates(model);
  let lastErr = null;

  for (let i = 0; i < candidates.length; i++) {
    const modelName = candidates[i];
    try {
      const text = await callGeminiOnce({ messages, model: modelName, temperature, systemPrompt });
      if (i > 0) {
        console.log(`[ravxxAI] Fallback model succeeded: ${modelName}`);
      }
      return {
        text,
        modelUsed: modelName,
        fallbackUsed: i > 0
      };
    } catch (err) {
      lastErr = err;

      // Do not fall back on client aborts or non-fallback-eligible errors.
      if (err && err.name === 'AbortError') {
        throw err;
      }
      if (!isFallbackEligibleError(err)) {
        throw err;
      }

      const next = candidates[i + 1];
      if (next) {
        console.log(`[ravxxAI] Model ${modelName} failed (${describeErrorStatus(err)}). Switching to backup model: ${next}`);
        continue;
      }
    }
  }

  // All models failed with fallback-eligible errors.
  const primary = candidates[0] || (model || DEFAULT_MODEL || 'gemini-3.5-flash-lite');
  const statusLabel = describeErrorStatus(lastErr);
  const err = new Error(`The primary model (${primary}) and backup models were temporarily busy or unavailable. Please try again in a moment. Last error: ${statusLabel}.`);
  err.status = (lastErr && Number.isInteger(lastErr.status)) ? lastErr.status : 503;
  err.friendly = true;
  err.allModelsFailed = true;
  err.lastStatus = statusLabel;
  throw err;
}

function extractGeminiText(data) {
  if (!data || !Array.isArray(data.candidates)) return '';
  for (const candidate of data.candidates) {
    const parts = candidate && candidate.content && Array.isArray(candidate.content.parts)
      ? candidate.content.parts
      : [];
    const texts = parts
      .map(p => (p && typeof p.text === 'string') ? p.text : '')
      .filter(Boolean);
    if (texts.length) return texts.join('\n');
  }
  return '';
}

// -----------------------------
// HTTP server
// -----------------------------
const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  // API: chat
  if (req.method === 'POST' && urlPath === '/api/chat') {
    try {
      const raw = await readBody(req);
      let payload = {};
      try { payload = JSON.parse(raw || '{}'); } catch (e) {
        sendJson(res, 400, { error: 'Invalid JSON body.' });
        return;
      }

      // Optional access-code check (enabled only when APP_PASSWORD is set on the server)
      if (APP_PASSWORD) {
        const provided = typeof payload.accessPassword === 'string' ? payload.accessPassword : '';
        if (provided !== APP_PASSWORD) {
          sendJson(res, 401, { error: 'Access password required. Please enter the correct password to continue.', passwordRequired: true });
          return;
        }
      }

      const messages = Array.isArray(payload.messages) ? payload.messages : [];
      const model = typeof payload.model === 'string' && payload.model.trim() ? payload.model.trim() : DEFAULT_MODEL;
      const temperature = typeof payload.temperature === 'number' ? payload.temperature : 0.7;
      const systemPrompt = typeof payload.systemPrompt === 'string' ? payload.systemPrompt : '';

      // Basic validation / limits
      const safeMessages = messages
        .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
        .slice(-30)
        .map(m => ({ role: m.role, content: String(m.content).slice(0, 20000) }));

      if (safeMessages.length === 0) {
        sendJson(res, 400, { error: 'No valid messages provided.' });
        return;
      }

      const result = await callGemini({ messages: safeMessages, model, temperature, systemPrompt });
      sendJson(res, 200, {
        reply: result.text,
        model: result.modelUsed,
        modelUsed: result.modelUsed,
        fallbackUsed: !!result.fallbackUsed
      });
    } catch (err) {
      const status = err && Number.isInteger(err.status) ? err.status : 500;
      const message = err && err.message ? err.message : 'Server error.';
      const payload = { error: message };
      if (err && (err.friendly || err.status === 503 || err.isTimeout)) {
        payload.friendly = true;
      }
      sendJson(res, status >= 400 && status < 600 ? status : 500, payload);
    }
    return;
  }

  // API: health/config (no secrets)
  if (req.method === 'GET' && urlPath === '/api/health') {
    sendJson(res, 200, {
      ok: true,
      hasApiKey: Boolean(GEMINI_API_KEY),
      defaultModel: DEFAULT_MODEL,
      passwordRequired: Boolean(APP_PASSWORD)
    });
    return;
  }

  // Static files
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  const filePath = safeFilePath(urlPath);
  if (!filePath) {
    sendJson(res, 400, { error: 'Bad request.' });
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      if (err.code === 'ENOENT') {
        // SPA-ish fallback to index.html for unknown routes
        const indexPath = path.join(ROOT, 'index.html');
        fs.readFile(indexPath, (e2, indexData) => {
          if (e2) {
            sendJson(res, 404, { error: 'Not found.' });
            return;
          }
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(indexData);
        });
        return;
      }
      sendJson(res, 500, { error: 'Failed to read file.' });
      return;
    }

    res.writeHead(200, {
      'Content-Type': contentTypeFor(filePath),
      'Cache-Control': 'no-store'
    });
    if (req.method === 'HEAD') {
      res.end();
    } else {
      res.end(data);
    }
  });
});

server.listen(PORT, HOST, () => {
  console.log('');
  console.log('ravxxAI is running!');
  console.log(`Open this in your browser: http://localhost:${PORT}`);
  console.log(`Listening on ${HOST}:${PORT}`);
  console.log('');
  if (!GEMINI_API_KEY) {
    console.log('WARNING: GEMINI_API_KEY is missing.');
    console.log('Create a .env file (copy .env.example) and add your key.');
  } else {
    console.log('Gemini API key: found (.env)');
  }
  if (APP_PASSWORD) {
    console.log('Access password: enabled (APP_PASSWORD is set)');
  } else {
    console.log('Access password: not required (APP_PASSWORD is not set)');
  }
  console.log(`Default model: ${DEFAULT_MODEL}`);
  console.log('');
});

const http = require('http');
const fs = require('fs');
const path = require('path');
const { loadRules, analyzeText, humanize } = require('./engine');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data, null, 2);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-API-Key',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) {
        reject(new Error('Payload too large (max 2MB)'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-API-Key',
    });
    return res.end();
  }

  // API Routes
  if (url.pathname === '/v1/health' && req.method === 'GET') {
    return sendJson(res, 200, {
      status: 'healthy',
      engine: 'Local Deterministic Humanizer v1.0',
      engine_ready: true,
      mode: 'offline-local',
      timestamp: Date.now() / 1000,
    });
  }

  if (url.pathname === '/v1/rules' && req.method === 'GET') {
    const r = loadRules();
    return sendJson(res, 200, {
      synonyms: Object.keys(r.synonyms).length,
      phrases: r.phrases.length,
      discourse_markers: Object.keys(r.discourse).length,
      determiners: Object.keys(r.determiners).length,
      hedge_words: r.hedgeWords.length,
      transitions: Object.values(r.transitions).flat().length,
      appositives: Object.keys(r.appositives).length,
      protected_terms: r.protectedTerms.length,
    });
  }

  if (url.pathname === '/v1/analyze' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      if (!body.text || typeof body.text !== 'string') {
        return sendJson(res, 400, { success: false, error: 'Missing required field: text' });
      }
      return sendJson(res, 200, { success: true, ...analyzeText(body.text) });
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  if (url.pathname === '/v1/humanize' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      if (!body.text || typeof body.text !== 'string' || body.text.trim().length < 5) {
        return sendJson(res, 400, {
          success: false,
          error: 'Field "text" is required (minimum 5 characters).',
        });
      }
      const result = humanize(body);
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, 400, { success: false, error: err.message });
    }
  }

  // Static files
  let filePath = url.pathname === '/' ? '/index.html' : url.pathname;
  filePath = path.normalize(filePath).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(PUBLIC_DIR, filePath);

  if (fullPath.startsWith(PUBLIC_DIR) && fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
    const ext = path.extname(fullPath);
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    return fs.createReadStream(fullPath).pipe(res);
  }

  sendJson(res, 404, { success: false, error: 'Not found' });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n  Local Humanizer running at: http://127.0.0.1:${PORT}`);
  console.log(`  API endpoint:               POST http://127.0.0.1:${PORT}/v1/humanize`);
  console.log(`  Health check:               GET  http://127.0.0.1:${PORT}/v1/health\n`);
});

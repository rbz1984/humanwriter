const { loadRules } = require('../../engine');

module.exports = (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-API-Key');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ success: false, error: 'Method not allowed' });

  let engineReady = false;
  try {
    loadRules();
    engineReady = true;
  } catch {
    engineReady = false;
  }

  return res.status(200).json({
    status: 'healthy',
    engine: 'Local Deterministic Humanizer v1.0',
    engine_ready: engineReady,
    mode: 'vercel-serverless',
    timestamp: Date.now() / 1000,
  });
};

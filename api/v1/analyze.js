const { analyzeText } = require('../../engine');

module.exports = (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-API-Key');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    if (!body.text || typeof body.text !== 'string') {
      return res.status(400).json({ success: false, error: 'Missing required field: text' });
    }
    return res.status(200).json({ success: true, ...analyzeText(body.text) });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }
};

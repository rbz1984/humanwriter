const { humanize } = require('../../engine');

module.exports = (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-API-Key');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    if (!body.text || typeof body.text !== 'string' || body.text.trim().length < 5) {
      return res.status(400).json({
        success: false,
        error: 'Field "text" is required (minimum 5 characters).',
      });
    }
    return res.status(200).json(humanize(body));
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }
};

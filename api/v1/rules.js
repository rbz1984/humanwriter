const { loadRules } = require('../../engine');

module.exports = (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-API-Key');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ success: false, error: 'Method not allowed' });

  try {
    const r = loadRules();
    return res.status(200).json({
      synonyms: Object.keys(r.synonyms).length,
      phrases: r.phrases.length,
      discourse_markers: Object.keys(r.discourse).length,
      determiners: Object.keys(r.determiners).length,
      hedge_words: r.hedgeWords.length,
      transitions: Object.values(r.transitions).flat().length,
      appositives: Object.keys(r.appositives).length,
      protected_terms: r.protectedTerms.length,
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
};

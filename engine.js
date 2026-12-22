const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const RULES_DIR = path.join(__dirname, 'rules');

function stripPrompt(data) {
  if (Array.isArray(data)) {
    return data.filter((item, idx) => !(idx === 0 && item && typeof item === 'object' && '__prompt__' in item));
  }
  if (data && typeof data === 'object') {
    const copy = { ...data };
    delete copy.__prompt__;
    return copy;
  }
  return data;
}

function loadJson(filename) {
  const fullPath = path.join(RULES_DIR, filename);
  return stripPrompt(JSON.parse(fs.readFileSync(fullPath, 'utf8')));
}

function loadRules() {
  return {
    synonyms: loadJson('synonyms.json'),
    phrases: loadJson('phrases.json'),
    discourse: loadJson('discourse.json'),
    determiners: loadJson('determiners.json'),
    hedgeWords: loadJson('hedge_words.json'),
    transitions: loadJson('transitions.json'),
    appositives: loadJson('appositives.json'),
    protectedTerms: loadJson('protected_terms.json'),
  };
}

// Deterministic seeded PRNG (Mulberry32)
function createRng(seed) {
  let state = seed === null || seed === undefined || seed === ''
    ? Math.floor(Math.random() * 0xffffffff)
    : Number(seed) >>> 0;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function matchCase(source, target) {
  if (!source || !target) return target;
  if (source === source.toUpperCase() && source.length > 1) return target.toUpperCase();
  if (source[0] === source[0].toUpperCase()) return target[0].toUpperCase() + target.slice(1);
  return target;
}

function countWords(text) {
  const clean = text.trim();
  if (!clean) return 0;
  return clean.split(/\s+/).length;
}

function getSentences(text) {
  return text
    .split(/(?<=[.!?])\s+/)
    .map(s => s.trim())
    .filter(Boolean);
}

function computeBurstiness(text) {
  const sentences = getSentences(text);
  if (sentences.length < 2) return 0;
  const lengths = sentences.map(countWords);
  const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
  const variance = lengths.reduce((acc, len) => acc + Math.pow(len - mean, 2), 0) / lengths.length;
  return Number(Math.sqrt(variance).toFixed(2));
}

function computeCompressionEntropy(text) {
  if (!text || text.trim().length < 10) return { ratio: 0, entropyScore: 0 };
  const buf = Buffer.from(text, 'utf8');
  const compressed = zlib.deflateSync(buf);
  const ratio = compressed.length / buf.length;
  // Normalize roughly into a 0..100 human-like unpredictability score
  const entropyScore = Math.max(0, Math.min(100, Math.round(ratio * 100)));
  return { ratio: Number(ratio.toFixed(3)), entropyScore };
}

function extractNgrams(text, k = 5) {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const set = new Set();
  for (let i = 0; i <= words.length - k; i++) {
    set.add(words.slice(i, i + k).join(' '));
  }
  return { words, set };
}

function computeNgramOverlap(source, output, k = 5) {
  const src = extractNgrams(source, k);
  const out = extractNgrams(output, k);
  if (src.set.size === 0) return { surviving: 0, total: 0, overlapPct: 0, matches: [] };
  const matches = [];
  for (const g of src.set) {
    if (out.set.has(g)) matches.push(g);
  }
  const overlapPct = Number(((matches.length / src.set.size) * 100).toFixed(1));
  return { surviving: matches.length, total: src.set.size, overlapPct, matches: matches.slice(0, 12) };
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function analyzeText(text) {
  const rules = loadRules();
  const words = countWords(text);
  const sentences = getSentences(text).length;
  const burstiness = computeBurstiness(text);
  const entropy = computeCompressionEntropy(text);

  const clicheHits = [];
  for (const [pattern, replacement, label] of rules.phrases) {
    const re = new RegExp(pattern, 'gi');
    const found = text.match(re);
    if (found) {
      clicheHits.push({ phrase: found[0], suggestion: replacement.trim(), category: label });
    }
  }

  return {
    words,
    sentences,
    burstiness,
    compression_ratio: entropy.ratio,
    entropy_score: entropy.entropyScore,
    cliche_count: clicheHits.length,
    cliche_hits: clicheHits,
  };
}

function humanize(input) {
  const start = performance.now();
  const rules = loadRules();

  const rawText = String(input.text || '');
  const intensity = Math.max(10, Math.min(100, Number(input.intensity ?? 75)));
  const style = String(input.style || 'academic').toLowerCase();
  const seed = input.seed ?? null;
  const rng = createRng(seed);

  // Power curve matching v1.5 spec: (intensity / 100) ** 0.75
  const effRate = Math.pow(intensity / 100, 0.75);

  const opts = {
    enable_phrase_rewrite: input.enable_phrase_rewrite !== false,
    enable_synonyms: input.enable_synonyms !== false,
    enable_determiner_swap: input.enable_determiner_swap !== false,
    enable_discourse_rotate: input.enable_discourse_rotate !== false,
    enable_clause_reorder: input.enable_clause_reorder !== false,
    enable_voice_transform: input.enable_voice_transform !== false,
    enable_hedge_inject: input.enable_hedge_inject === true,
    enable_transition_inject: input.enable_transition_inject === true,
    enable_appositive: input.enable_appositive === true,
    enable_sentence_fusion: input.enable_sentence_fusion === true,
    enable_ngram_audit: input.enable_ngram_audit !== false,
    synonym_alignment: Math.max(0.5, Math.min(1.0, Number(input.synonym_alignment ?? 0.85))),
    random_alignment: Boolean(input.random_alignment),
    protected_terms: Array.isArray(input.protected_terms)
      ? input.protected_terms.map(t => String(t).trim()).filter(Boolean)
      : [],
  };

  // Telemetry & state tracking
  const changes = [];
  const stageCounts = {};
  const bump = (stage) => {
    stageCounts[stage] = (stageCounts[stage] || 0) + 1;
  };

  // Memory buffers to prevent repetition
  const synonymFifo = [];
  const MAX_FIFO = 15;
  const usedDeterminers = new Set();
  const usedDiscourse = {};
  const usedAppositives = new Set();

  // 1. Mask protected tokens (LaTeX, math, URLs, user/default protected terms)
  const placeholders = [];
  const mask = (match) => {
    const token = `\u0000PH${String(placeholders.length).padStart(4, '0')}\u0000`;
    placeholders.push(match);
    return token;
  };

  let text = rawText;
  // Mask URLs & inline/display math & LaTeX commands
  text = text.replace(/https?:\/\/[^\s)]+/g, mask);
  text = text.replace(/\$\$[\s\S]*?\$\$|\$[^$\n]+\$/g, mask);
  text = text.replace(/\\[a-zA-Z]+(?:\{[^}]*\})?/g, mask);

  // Mask protected terms (longest first)
  const allProtected = [...new Set([...opts.protected_terms, ...rules.protectedTerms])]
    .sort((a, b) => b.length - a.length);
  for (const term of allProtected) {
    if (!term) continue;
    const re = new RegExp(`\\b${escapeRegex(term)}\\b`, 'gi');
    text = text.replace(re, mask);
  }

  // Helper: pick synonym respecting FIFO buffer & sentence uniqueness
  const pickSynonym = (word, sentenceLower) => {
    const candidates = rules.synonyms[word.toLowerCase()];
    if (!candidates || candidates.length === 0) return null;
    const filtered = candidates.filter(c => {
      const lc = c.toLowerCase();
      return !synonymFifo.includes(lc) && !sentenceLower.includes(lc);
    });
    const pool = filtered.length > 0 ? filtered : candidates;
    // Lower alignment prefers rarer (earlier) choices; high alignment blends
    const idx = opts.random_alignment
      ? Math.floor(rng() * pool.length)
      : Math.floor(rng() * Math.min(pool.length, style === 'academic' ? pool.length : 3));
    const chosen = pool[idx];
    synonymFifo.push(chosen.toLowerCase());
    if (synonymFifo.length > MAX_FIFO) synonymFifo.shift();
    return chosen;
  };

  // Process paragraph by paragraph to preserve line breaks
  const paragraphs = text.split(/(\n+)/);
  const processedParagraphs = paragraphs.map((chunk) => {
    if (/^\n+$/.test(chunk) || !chunk.trim()) return chunk;

    let sentences = getSentences(chunk);
    if (sentences.length === 0) return chunk;

    // Stage 2: Phrase rewrites
    if (opts.enable_phrase_rewrite) {
      sentences = sentences.map((s) => {
        let out = s;
        for (const [pattern, replacement] of rules.phrases) {
          const re = new RegExp(pattern, 'gi');
          if (re.test(out)) {
            out = out.replace(new RegExp(pattern, 'gi'), (m) => {
              const rep = matchCase(m, replacement);
              changes.push({ stage: 'phrase_rewrite', from: m, to: rep.trim() });
              bump('phrase_rewrite');
              return rep;
            });
          }
        }
        return out;
      });
    }

    // Stage 3: Discourse marker rotation (PDTB 2.0 anti-repetition)
    if (opts.enable_discourse_rotate) {
      sentences = sentences.map((s) => {
        for (const [marker, alts] of Object.entries(rules.discourse)) {
          const re = new RegExp(`^${escapeRegex(marker)}\\b`, 'i');
          if (re.test(s) && rng() < Math.min(0.95, effRate * 0.9)) {
            const used = usedDiscourse[marker] || new Set();
            const avail = alts.filter(a => !used.has(a));
            const pool = avail.length > 0 ? avail : alts;
            const chosen = pool[Math.floor(rng() * pool.length)];
            used.add(chosen);
            usedDiscourse[marker] = used;
            const next = s.replace(re, (m) => matchCase(m, chosen));
            changes.push({ stage: 'discourse_rotate', from: marker, to: chosen });
            bump('discourse_rotate');
            return next;
          }
        }
        return s;
      });
    }

    // Stage 4: Synonym swapping (1:1 parity, respects alignment)
    if (opts.enable_synonyms) {
      const swapProb = Math.min(0.95, effRate * (1.25 - opts.synonym_alignment * 0.55));
      sentences = sentences.map((s) => {
        const sentenceLower = s.toLowerCase();
        return s.replace(/\b[A-Za-z]{3,}\b/g, (word) => {
          if (!rules.synonyms[word.toLowerCase()]) return word;
          if (rng() > swapProb) return word;
          const syn = pickSynonym(word, sentenceLower);
          if (!syn || syn.toLowerCase() === word.toLowerCase()) return word;
          const rep = matchCase(word, syn);
          changes.push({ stage: 'synonym_swap', from: word, to: rep });
          bump('synonym_swap');
          return rep;
        });
      });
    }

    // Stage 5: Determiner swapping
    if (opts.enable_determiner_swap) {
      sentences = sentences.map((s) => {
        return s.replace(/\b(several|many|some|few|most|each|every|such|other|another)\b/gi, (det) => {
          if (rng() > effRate * 0.45) return det;
          const alts = rules.determiners[det.toLowerCase()];
          if (!alts) return det;
          const avail = alts.filter(a => !usedDeterminers.has(a));
          const pool = avail.length > 0 ? avail : alts;
          const chosen = pool[Math.floor(rng() * pool.length)];
          usedDeterminers.add(chosen);
          const rep = matchCase(det, chosen);
          changes.push({ stage: 'determiner_swap', from: det, to: rep });
          bump('determiner_swap');
          return rep;
        });
      });
    }

    // Stage 6: Clause word reordering (prepositional phrase fronting)
    if (opts.enable_clause_reorder) {
      sentences = sentences.map((s) => {
        if (s.length < 65 || s.includes('\u0000') || rng() > effRate * 0.35) return s;
        const m = s.match(/^((?:In|For|Using|With|Through|By)\s+[^,]{6,45}),\s+([a-z][^.]+\.)$/);
        if (m) {
          const lead = m[1][0].toLowerCase() + m[1].slice(1);
          const rest = m[2][0].toUpperCase() + m[2].slice(1, -1);
          const next = `${rest}, ${lead}.`;
          changes.push({ stage: 'clause_reorder', from: m[1], to: `(moved to end)` });
          bump('clause_reorder');
          return next;
        }
        return s;
      });
    }

    // Stage 7: Active -> Passive voice transform (skips sentences with and/but/or)
    if (opts.enable_voice_transform) {
      const verbMap = {
        analyzed: 'were analyzed',
        scrutinized: 'were scrutinized',
        examined: 'were examined',
        evaluated: 'were evaluated',
        assessed: 'were assessed',
        validated: 'were validated',
        verified: 'were verified',
        implemented: 'were implemented',
        executed: 'were executed',
      };
      sentences = sentences.map((s) => {
        if (s.length < 40 || s.includes('\u0000') || /\b(and|but|or)\b/i.test(s)) return s;
        if (rng() > effRate * 0.45) return s;
        const m = s.match(/^(We|Researchers|Scientists|The authors)\s+(\w+)\s+(the\s+[a-z\s-]+)\.?$/i);
        if (m && verbMap[m[2].toLowerCase()]) {
          const obj = m[3].trim();
          const capObj = obj[0].toUpperCase() + obj.slice(1);
          const next = `${capObj} ${verbMap[m[2].toLowerCase()]}.`;
          changes.push({ stage: 'voice_transform', from: s, to: next });
          bump('voice_transform');
          return next;
        }
        return s;
      });
    }

    // Stage 8: Appositive injection (expansion, once per doc)
    if (opts.enable_appositive) {
      sentences = sentences.map((s) => {
        if (rng() > effRate * 0.55) return s;
        for (const [term, def] of Object.entries(rules.appositives)) {
          if (usedAppositives.has(term)) continue;
          const re = new RegExp(`\\b(${escapeRegex(term)})\\b(?!,)`, 'i');
          if (re.test(s)) {
            usedAppositives.add(term);
            const next = s.replace(re, `$1, ${def},`);
            changes.push({ stage: 'appositive_inject', from: term, to: `${term}, ${def},` });
            bump('appositive_inject');
            return next;
          }
        }
        return s;
      });
    }

    // Stage 9: Hedge word injection (expansion)
    if (opts.enable_hedge_inject) {
      sentences = sentences.map((s) => {
        if (s.length < 60 || !s.includes(', ') || rng() > effRate * 0.35) return s;
        const hedge = rules.hedgeWords[Math.floor(rng() * rules.hedgeWords.length)];
        const next = s.replace(/,\s+([a-z])/, `, ${hedge}, $1`);
        if (next !== s) {
          changes.push({ stage: 'hedge_inject', from: ',', to: `, ${hedge},` });
          bump('hedge_inject');
        }
        return next;
      });
    }

    // Stage 10: Transition injection (expansion)
    if (opts.enable_transition_inject && sentences.length > 1) {
      const allTrans = Object.values(rules.transitions).flat();
      sentences = sentences.map((s, idx) => {
        if (idx === 0 || s.length < 55 || rng() > effRate * 0.30) return s;
        if (/^(However|Therefore|Moreover|Furthermore|Additionally|In addition|Consequently|Also|Specifically|Indeed|Notably|Thus|Hence)\b/i.test(s)) {
          return s;
        }
        const t = allTrans[Math.floor(rng() * allTrans.length)];
        const next = `${t}, ${s[0].toLowerCase()}${s.slice(1)}`;
        changes.push({ stage: 'transition_inject', from: s.slice(0, 12) + '...', to: `${t}, ...` });
        bump('transition_inject');
        return next;
      });
    }

    // Stage 11: Sentence fusion (anti-burstiness, expansion)
    if (opts.enable_sentence_fusion && sentences.length >= 2) {
      const fused = [];
      const connectors = [', which consequently ', ', thereby leading to ', ', and as a result, '];
      for (let i = 0; i < sentences.length; i++) {
        const cur = sentences[i];
        const nxt = sentences[i + 1];
        if (nxt && cur.length < 75 && nxt.length < 75 && !cur.includes('\u0000') && !nxt.includes('\u0000') && rng() < effRate * 0.35) {
          const conn = connectors[Math.floor(rng() * connectors.length)];
          const merged = `${cur.replace(/\.$/, '')}${conn}${nxt[0].toLowerCase()}${nxt.slice(1)}`;
          fused.push(merged);
          changes.push({ stage: 'sentence_fusion', from: `${cur} ${nxt}`, to: merged });
          bump('sentence_fusion');
          i++;
        } else {
          fused.push(cur);
        }
      }
      sentences = fused;
    }

    // Stage 12: Clean spacing artifacts
    return sentences
      .map(s => s.replace(/\s+,/g, ',').replace(/\s{2,}/g, ' ').replace(/,\s*,/g, ',').trim())
      .join(' ');
  });

  text = processedParagraphs.join('');

  // Restore masked placeholders
  text = text.replace(/\u0000PH(\d{4})\u0000/g, (_, idx) => placeholders[Number(idx)] ?? '');

  // Post-pass: Source-aware 5-gram overlap check
  const overlap = opts.enable_ngram_audit
    ? computeNgramOverlap(rawText, text, 5)
    : { surviving: 0, total: 0, overlapPct: 0, matches: [] };

  const beforeEntropy = computeCompressionEntropy(rawText);
  const afterEntropy = computeCompressionEntropy(text);
  const beforeBurstiness = computeBurstiness(rawText);
  const afterBurstiness = computeBurstiness(text);
  const wordsBefore = countWords(rawText);
  const wordsAfter = countWords(text);
  const latencyMs = Number((performance.now() - start).toFixed(2));

  return {
    success: true,
    humanized_text: text,
    words_processed: wordsBefore,
    words_after: wordsAfter,
    word_delta: wordsAfter - wordsBefore,
    modifications_count: changes.length,
    latency_ms: latencyMs,
    effective_rate: Number((effRate * 100).toFixed(1)),
    metrics: {
      before: {
        words: wordsBefore,
        burstiness: beforeBurstiness,
        entropy_score: beforeEntropy.entropyScore,
        compression_ratio: beforeEntropy.ratio,
      },
      after: {
        words: wordsAfter,
        burstiness: afterBurstiness,
        entropy_score: afterEntropy.entropyScore,
        compression_ratio: afterEntropy.ratio,
      },
      ngram_audit: overlap,
    },
    telemetry: {
      total_modifications: changes.length,
      stages_applied: Object.keys(stageCounts),
      stage_counts: stageCounts,
      changes: changes.slice(0, 60),
    },
  };
}

module.exports = { loadRules, analyzeText, humanize };

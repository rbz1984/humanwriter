const SAMPLES = {
  academic:
    "Furthermore, in this study, we analyzed the results to delve into the comprehensive tapestry of modern neural networks. This paper plays a pivotal role in illustrating that deep learning models frequently provide a robust framework for large datasets. However, previous studies have shown that many approaches suffer from significant problems regarding computational accuracy. In conclusion, it is worth noting that further research is needed in order to validate these findings.",
  essay:
    "Moreover, in today's fast-paced digital era, the impact of social connectivity cannot be overlooked. This experience serves as a critical milestone in my personal journey. Specifically, it allows us to delve deep into the multifaceted dimensions of empathy and learning. Ultimately, this paradigm shift has strongly shaped how many students evaluate important ideas in daily life.",
  latex:
    "Using the Crank-Nicolson method, we analyzed the partial differential equation $\\frac{\\partial u}{\\partial t} = \\alpha \\frac{\\partial^2 u}{\\partial x^2}$ to evaluate convergence. Furthermore, in this study, we used PyTorch and ResNet-50 to validate the results against baseline models. As shown in \\cite{smith2024}, the interplay between stability and accuracy provides a robust framework for numerical simulations."
};

const PRESETS = {
  balanced: {
    intensity: 75,
    alignment: 0.85,
    t_phrase: true,
    t_synonyms: true,
    t_determiners: true,
    t_discourse: true,
    t_reorder: true,
    t_voice: true,
    t_ngram: true,
    t_randAlign: false,
    t_hedge: false,
    t_transition: false,
    t_appositive: false,
    t_fusion: false,
  },
  zero: {
    intensity: 80,
    alignment: 0.85,
    t_phrase: false,
    t_synonyms: true,
    t_determiners: true,
    t_discourse: false,
    t_reorder: true,
    t_voice: false,
    t_ngram: true,
    t_randAlign: false,
    t_hedge: false,
    t_transition: false,
    t_appositive: false,
    t_fusion: false,
  },
  aggressive: {
    intensity: 95,
    alignment: 0.65,
    t_phrase: true,
    t_synonyms: true,
    t_determiners: true,
    t_discourse: true,
    t_reorder: true,
    t_voice: true,
    t_ngram: true,
    t_randAlign: true,
    t_hedge: true,
    t_transition: true,
    t_appositive: true,
    t_fusion: true,
  },
};

const $ = (id) => document.getElementById(id);

const els = {
  status: $('engineStatus'),
  rulesBadge: $('rulesBadge'),
  themeToggle: $('themeToggle'),
  inputText: $('inputText'),
  outputText: $('outputText'),
  outputCleanWrap: $('outputCleanWrap'),
  outputDiff: $('outputDiff'),
  inputStats: $('inputStats'),
  outputStats: $('outputStats'),
  clicheBadge: $('clicheBadge'),
  deltaBadge: $('deltaBadge'),
  latencyTag: $('latencyTag'),
  intensity: $('intensity'),
  intensityVal: $('intensityVal'),
  alignment: $('alignment'),
  alignmentVal: $('alignmentVal'),
  styleSelect: $('styleSelect'),
  seedInput: $('seedInput'),
  protectedTerms: $('protectedTerms'),
  humanizeBtn: $('humanizeBtn'),
  clearBtn: $('clearBtn'),
  copyBtn: $('copyBtn'),
  downloadBtn: $('downloadBtn'),
  fileInput: $('fileInput'),
  copyCurlBtn: $('copyCurlBtn'),
  curlPreview: $('curlPreview'),
  entropyBefore: $('entropyBefore'),
  entropyAfter: $('entropyAfter'),
  burstBefore: $('burstBefore'),
  burstAfter: $('burstAfter'),
  ngramPct: $('ngramPct'),
  ngramBar: $('ngramBar'),
  ngramSub: $('ngramSub'),
  totalEdits: $('totalEdits'),
  stagesSub: $('stagesSub'),
  logCard: $('logCard'),
  stagePills: $('stagePills'),
  changesList: $('changesList'),
  toast: $('toast'),
};

let lastOriginal = '';
let lastOutput = '';
let analyzeTimer = null;

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.add('show');
  setTimeout(() => els.toast.classList.remove('show'), 2200);
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// Simple LCS word-level diff highlighter
function renderDiff(before, after) {
  const a = before.trim().split(/\s+/).filter(Boolean);
  const b = after.trim().split(/\s+/).filter(Boolean);
  if (a.length === 0 && b.length === 0) return '';

  // For very long texts, fall back to simple changed-token highlighting
  if (a.length * b.length > 120000) {
    return escapeHtml(after);
  }

  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
      else dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const parts = [];
  let i = 0, j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      parts.push(escapeHtml(a[i]));
      i++; j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      parts.push(`<span class="diff-del">${escapeHtml(a[i])}</span>`);
      i++;
    } else {
      parts.push(`<span class="diff-ins">${escapeHtml(b[j])}</span>`);
      j++;
    }
  }
  while (i < m) parts.push(`<span class="diff-del">${escapeHtml(a[i++])}</span>`);
  while (j < n) parts.push(`<span class="diff-ins">${escapeHtml(b[j++])}</span>`);
  return parts.join(' ');
}

function getPayload() {
  const terms = els.protectedTerms.value
    .split(',')
    .map(t => t.trim())
    .filter(Boolean);

  return {
    text: els.inputText.value,
    intensity: Number(els.intensity.value),
    synonym_alignment: Number(els.alignment.value),
    style: els.styleSelect.value,
    seed: els.seedInput.value === '' ? null : Number(els.seedInput.value),
    protected_terms: terms,
    enable_phrase_rewrite: $('t_phrase').checked,
    enable_synonyms: $('t_synonyms').checked,
    enable_determiner_swap: $('t_determiners').checked,
    enable_discourse_rotate: $('t_discourse').checked,
    enable_clause_reorder: $('t_reorder').checked,
    enable_voice_transform: $('t_voice').checked,
    enable_ngram_audit: $('t_ngram').checked,
    random_alignment: $('t_randAlign').checked,
    enable_hedge_inject: $('t_hedge').checked,
    enable_transition_inject: $('t_transition').checked,
    enable_appositive: $('t_appositive').checked,
    enable_sentence_fusion: $('t_fusion').checked,
  };
}

function updateCurlPreview() {
  const payload = getPayload();
  const preview = {
    ...payload,
    text: payload.text.length > 80 ? payload.text.slice(0, 80) + '...' : payload.text,
  };
  const apiBase = window.location.origin.startsWith('http') ? window.location.origin : 'http://127.0.0.1:3000';
  els.curlPreview.textContent =
    `curl -X POST ${apiBase}/v1/humanize \\\n` +
    `  -H "Content-Type: application/json" \\\n` +
    `  -d '${JSON.stringify(preview, null, 2)}'`;
}

function updateInputStats() {
  const text = els.inputText.value.trim();
  const words = text ? text.split(/\s+/).length : 0;
  const sentences = text ? text.split(/(?<=[.!?])\s+/).filter(Boolean).length : 0;
  els.inputStats.textContent = `${words} words · ${sentences} sentences`;

  clearTimeout(analyzeTimer);
  if (text.length < 10) {
    els.clicheBadge.classList.add('hidden');
    return;
  }
  analyzeTimer = setTimeout(async () => {
    try {
      const res = await fetch('/v1/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      const data = await res.json();
      if (data.success && data.cliche_count > 0) {
        els.clicheBadge.textContent = `${data.cliche_count} AI cliché${data.cliche_count > 1 ? 's' : ''} detected`;
        els.clicheBadge.classList.remove('hidden');
      } else {
        els.clicheBadge.classList.add('hidden');
      }
    } catch {
      // ignore offline transient error
    }
  }, 260);
}

async function runHumanize() {
  const payload = getPayload();
  if (!payload.text || payload.text.trim().length < 5) {
    showToast('Enter at least 5 characters first.');
    return;
  }

  els.humanizeBtn.disabled = true;
  els.humanizeBtn.querySelector('span').textContent = 'Processing...';

  try {
    const res = await fetch('/v1/humanize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!data.success) {
      showToast(data.error || 'Failed to process text');
      return;
    }

    lastOriginal = payload.text;
    lastOutput = data.humanized_text;

    els.outputText.value = data.humanized_text;
    els.outputDiff.innerHTML = renderDiff(lastOriginal, lastOutput);

    els.latencyTag.textContent = `${data.latency_ms} ms`;
    els.latencyTag.classList.remove('hidden');
    els.outputStats.textContent = `${data.words_after} words · ${data.modifications_count} edits`;

    const sign = data.word_delta > 0 ? `+${data.word_delta}` : `${data.word_delta}`;
    els.deltaBadge.textContent = `Δ ${sign} words`;
    els.deltaBadge.classList.toggle('zero', data.word_delta === 0);

    // Metrics
    els.entropyBefore.textContent = data.metrics.before.entropy_score;
    els.entropyAfter.textContent = data.metrics.after.entropy_score;
    els.burstBefore.textContent = data.metrics.before.burstiness;
    els.burstAfter.textContent = data.metrics.after.burstiness;

    const ng = data.metrics.ngram_audit;
    els.ngramPct.textContent = `${ng.overlapPct}%`;
    els.ngramBar.style.width = `${Math.min(100, ng.overlapPct)}%`;
    els.ngramSub.textContent = `${ng.surviving} of ${ng.total} original 5-grams survived`;

    els.totalEdits.textContent = data.modifications_count;
    els.stagesSub.textContent = `Effective rate: ${data.effective_rate}%`;

    // Telemetry log
    const counts = data.telemetry.stage_counts || {};
    els.stagePills.innerHTML = Object.entries(counts)
      .map(([k, v]) => `<span class="stage-pill">${escapeHtml(k)}: ${v}</span>`)
      .join('');

    els.changesList.innerHTML = (data.telemetry.changes || [])
      .map(
        (c) =>
          `<div class="change-item">
            <span class="change-stage">${escapeHtml(c.stage.replace(/_/g, ' '))}</span>
            <span><span class="diff-del">${escapeHtml(c.from)}</span> → <span class="diff-ins">${escapeHtml(c.to)}</span></span>
          </div>`
      )
      .join('');
    els.logCard.classList.toggle('hidden', (data.telemetry.changes || []).length === 0);

    updateCurlPreview();
  } catch (err) {
    showToast('Server error: ' + err.message);
  } finally {
    els.humanizeBtn.disabled = false;
    els.humanizeBtn.querySelector('span').textContent = 'Humanize Text';
  }
}

async function init() {
  // Restore theme
  const saved = localStorage.getItem('lh_theme');
  if (saved) document.documentElement.setAttribute('data-theme', saved);

  // Health + rules
  try {
    const [hRes, rRes] = await Promise.all([fetch('/v1/health'), fetch('/v1/rules')]);
    const h = await hRes.json();
    const r = await rRes.json();
    if (h.status === 'healthy') {
      els.status.innerHTML = `<span class="dot"></span> Local Engine Online`;
      els.status.classList.add('online');
    }
    const total = Object.values(r).reduce((a, b) => a + b, 0);
    els.rulesBadge.textContent = `${total} Rules Loaded`;
  } catch {
    els.status.innerHTML = `<span class="dot"></span> Server Offline`;
    els.rulesBadge.textContent = 'No connection';
  }

  // Load default academic sample
  els.inputText.value = SAMPLES.academic;
  updateInputStats();
  updateCurlPreview();
}

// Event bindings
els.themeToggle.addEventListener('click', () => {
  const cur = document.documentElement.getAttribute('data-theme');
  const next = cur === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('lh_theme', next);
});

els.intensity.addEventListener('input', () => {
  els.intensityVal.textContent = `${els.intensity.value}%`;
  updateCurlPreview();
});

els.alignment.addEventListener('input', () => {
  els.alignmentVal.textContent = Number(els.alignment.value).toFixed(2);
  updateCurlPreview();
});

document.querySelectorAll('input[type="checkbox"], #styleSelect, #seedInput, #protectedTerms').forEach((el) => {
  el.addEventListener('change', updateCurlPreview);
});

els.inputText.addEventListener('input', () => {
  updateInputStats();
  updateCurlPreview();
});

els.humanizeBtn.addEventListener('click', runHumanize);

// Ctrl/Cmd + Enter shortcut
els.inputText.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') runHumanize();
});

// Presets
document.querySelectorAll('[data-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-preset]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const p = PRESETS[btn.dataset.preset];
    if (!p) return;
    els.intensity.value = p.intensity;
    els.intensityVal.textContent = `${p.intensity}%`;
    els.alignment.value = p.alignment;
    els.alignmentVal.textContent = Number(p.alignment).toFixed(2);
    for (const [key, val] of Object.entries(p)) {
      if (key.startsWith('t_') && $(key)) $(key).checked = val;
    }
    updateCurlPreview();
    showToast(`Preset applied: ${btn.textContent}`);
  });
});

// Samples
document.querySelectorAll('[data-sample]').forEach((btn) => {
  btn.addEventListener('click', () => {
    els.inputText.value = SAMPLES[btn.dataset.sample] || '';
    updateInputStats();
    updateCurlPreview();
    runHumanize();
  });
});

// View toggle (Clean / Diff)
document.querySelectorAll('[data-view]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-view]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const isDiff = btn.dataset.view === 'diff';
    els.outputCleanWrap.classList.toggle('hidden', isDiff);
    els.outputDiff.classList.toggle('hidden', !isDiff);
    if (isDiff && lastOutput) {
      els.outputDiff.innerHTML = renderDiff(lastOriginal, lastOutput);
    }
  });
});

els.clearBtn.addEventListener('click', () => {
  els.inputText.value = '';
  els.outputText.value = '';
  els.outputDiff.innerHTML = '';
  lastOriginal = '';
  lastOutput = '';
  els.logCard.classList.add('hidden');
  els.latencyTag.classList.add('hidden');
  updateInputStats();
  updateCurlPreview();
});

els.copyBtn.addEventListener('click', async () => {
  if (!els.outputText.value) return showToast('Nothing to copy yet.');
  await navigator.clipboard.writeText(els.outputText.value);
  showToast('Copied humanized text!');
});

els.copyCurlBtn.addEventListener('click', async () => {
  await navigator.clipboard.writeText(els.curlPreview.textContent);
  showToast('cURL command copied!');
});

els.downloadBtn.addEventListener('click', () => {
  if (!els.outputText.value) return showToast('Nothing to download yet.');
  const blob = new Blob([els.outputText.value], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'humanized_output.txt';
  a.click();
  URL.revokeObjectURL(a.href);
});

els.fileInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const text = await file.text();
  els.inputText.value = text;
  updateInputStats();
  updateCurlPreview();
  showToast(`Loaded ${file.name}`);
});

init();

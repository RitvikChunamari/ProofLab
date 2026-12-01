/**
 * Isolated storage, share-link encoding, and standalone HTML package generator for
 * ProofLab 3.0 Shareable Blinded Human Click-Tests.
 * Strictly isolated from `prooflab.sessions.v1` and automated audit stores.
 */

export const CLICK_TESTS_STORAGE_KEY = 'prooflab.clicktests.v1';

export interface ClickTestVariant {
  id: 'A' | 'B';
  label: string;
  imageDataUrl: string;
}

export interface ClickTestSpec {
  testId: string;
  createdAtIso: string;
  visitorGoal: string;
  variantA: ClickTestVariant;
  variantB: ClickTestVariant;
}

export interface ClickTestStageMeasurement {
  variantId: 'A' | 'B';
  blindedLabel: 'Option 1' | 'Option 2';
  timeMs: number;
  xPct: number;
  yPct: number;
  recordedAtIso: string;
}

export interface ClickTestResultEntry {
  resultId: string;
  testId: string;
  visitorGoal: string;
  order: 'AB' | 'BA';
  preferredVariant: 'A' | 'B' | 'tie';
  stage1: ClickTestStageMeasurement;
  stage2: ClickTestStageMeasurement;
  createdAtIso: string;
}

export function buildDemoClickTestMockups(): {
  visitorGoal: string;
  imageADataUrl: string;
  imageBDataUrl: string;
} {
  const svgA = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500">
    <rect width="800" height="500" fill="#0A0B0F"/>
    <rect x="36" y="36" width="728" height="428" fill="#11131A" stroke="#2A2F3D" stroke-width="2"/>
    <text x="64" y="88" fill="#A9B2C3" font-family="sans-serif" font-size="16">PLAN SETTINGS</text>
    <text x="64" y="132" fill="#FAFAFA" font-family="sans-serif" font-size="30" font-weight="700">Choose your billing cycle</text>
    <rect x="64" y="180" width="320" height="210" fill="#171A23" stroke="#2A2F3D"/>
    <text x="88" y="220" fill="#FAFAFA" font-family="sans-serif" font-size="22" font-weight="700">Monthly — $24/mo</text>
    <rect x="88" y="316" width="240" height="44" fill="#2A2F3D"/>
    <text x="150" y="344" fill="#FAFAFA" font-family="sans-serif" font-size="16" font-weight="600">Select Monthly</text>
    <rect x="416" y="180" width="320" height="210" fill="#171A23" stroke="#2A2F3D"/>
    <text x="440" y="220" fill="#FAFAFA" font-family="sans-serif" font-size="22" font-weight="700">Yearly — $19/mo</text>
    <text x="440" y="256" fill="#A9B2C3" font-family="sans-serif" font-size="14">Billed annually (details in footer)</text>
    <rect x="440" y="316" width="240" height="44" fill="#2A2F3D"/>
    <text x="515" y="344" fill="#D6DBE4" font-family="sans-serif" font-size="15">Switch Yearly</text>
  </svg>`;

  const svgB = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500">
    <rect width="800" height="500" fill="#0A0B0F"/>
    <rect x="36" y="36" width="728" height="428" fill="#11131A" stroke="#2A2F3D" stroke-width="2"/>
    <text x="64" y="88" fill="#60A5FA" font-family="sans-serif" font-size="16" font-weight="700">SIMPLE ANNUAL PRICING</text>
    <text x="64" y="132" fill="#FAFAFA" font-family="sans-serif" font-size="30" font-weight="700">Save 20% with annual billing</text>
    <rect x="64" y="180" width="320" height="210" fill="#171A23" stroke="#2A2F3D"/>
    <text x="88" y="220" fill="#D6DBE4" font-family="sans-serif" font-size="22" font-weight="600">Monthly — $24/mo</text>
    <rect x="88" y="316" width="240" height="44" fill="none" stroke="#A9B2C3" stroke-width="2"/>
    <text x="150" y="344" fill="#FAFAFA" font-family="sans-serif" font-size="16">Keep Monthly</text>
    <rect x="416" y="180" width="320" height="210" fill="#0B192E" stroke="#60A5FA" stroke-width="2"/>
    <text x="440" y="220" fill="#FAFAFA" font-family="sans-serif" font-size="22" font-weight="700">Annual Plan — $19/mo</text>
    <text x="440" y="254" fill="#4ADE80" font-family="sans-serif" font-size="15" font-weight="600">Save $60/year automatically</text>
    <rect x="440" y="316" width="240" height="44" fill="#60A5FA"/>
    <text x="478" y="344" fill="#000000" font-family="sans-serif" font-size="16" font-weight="700">Switch to Annual Billing</text>
  </svg>`;

  const encodeSvg = (svg: string) =>
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace(/\s+/g, ' '))}`;

  return {
    visitorGoal: 'Click where you would switch to annual billing',
    imageADataUrl: encodeSvg(svgA),
    imageBDataUrl: encodeSvg(svgB),
  };
}

export function encodeClickTestHash(spec: ClickTestSpec): {
  hash: string;
  tooLongForUrl: boolean;
} {
  const payload = JSON.stringify({
    v: 1,
    id: spec.testId,
    g: spec.visitorGoal,
    a: spec.variantA.imageDataUrl,
    b: spec.variantB.imageDataUrl,
    la: spec.variantA.label,
    lb: spec.variantB.label,
  });
  const bytes = new TextEncoder().encode(payload);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  const b64 = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return {
    hash: `#ct=${b64}`,
    tooLongForUrl: b64.length > 28_000,
  };
}

export function decodeClickTestHash(rawHash: string): ClickTestSpec | null {
  try {
    const clean = rawHash.startsWith('#') ? rawHash.slice(1) : rawHash;
    const match = clean.match(/^ct=([A-Za-z0-9_-]+)$/);
    if (!match || !match[1]) return null;
    const padded = match[1].replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
    if (
      parsed.v !== 1 ||
      typeof parsed.id !== 'string' ||
      typeof parsed.g !== 'string' ||
      typeof parsed.a !== 'string' ||
      typeof parsed.b !== 'string' ||
      !parsed.a.startsWith('data:image/') ||
      !parsed.b.startsWith('data:image/')
    ) {
      return null;
    }
    return {
      testId: parsed.id,
      createdAtIso: new Date().toISOString(),
      visitorGoal: parsed.g,
      variantA: {
        id: 'A',
        label: typeof parsed.la === 'string' && parsed.la ? parsed.la : 'Version A',
        imageDataUrl: parsed.a,
      },
      variantB: {
        id: 'B',
        label: typeof parsed.lb === 'string' && parsed.lb ? parsed.lb : 'Version B',
        imageDataUrl: parsed.b,
      },
    };
  } catch {
    return null;
  }
}

export function loadClickTestResults(): ClickTestResultEntry[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(CLICK_TESTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ClickTestResultEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveClickTestResult(entry: ClickTestResultEntry): ClickTestResultEntry[] {
  const existing = loadClickTestResults();
  const next = [entry, ...existing].slice(0, 50);
  try {
    window.localStorage?.setItem(CLICK_TESTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors safely
  }
  return next;
}

export function clearClickTestResults(): void {
  try {
    window.localStorage?.removeItem(CLICK_TESTS_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

function escHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates a 100% self-contained single-file AMOLED HTML blinded first-click test
 * that teammates or testers can open offline from Slack/PR/email without any URL limit or backend.
 */
export function buildStandaloneClickTestHtml(spec: ClickTestSpec): string {
  const safePayload = JSON.stringify({
    goal: spec.visitorGoal,
    labelA: spec.variantA.label,
    labelB: spec.variantB.label,
    imgA: spec.variantA.imageDataUrl,
    imgB: spec.variantB.imageDataUrl,
  }).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>ProofLab Blinded First-Click Test — ${escHtml(spec.visitorGoal)}</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 24px; background: #000000; color: #FAFAFA; font-family: -apple-system, BlinkMacSystemFont, sans-serif; line-height: 1.5; }
    .shell { max-width: 920px; margin: 0 auto; border: 1px solid #2A2F3D; border-radius: 22px; background: #0A0B0F; padding: 28px; }
    .badge { display: inline-block; font-family: monospace; font-size: 12px; color: #60A5FA; border: 1px solid #60A5FA; border-radius: 9999px; padding: 4px 12px; margin-bottom: 12px; }
    h1 { font-size: 28px; margin: 0 0 8px; }
    p { color: #D6DBE4; margin: 0 0 20px; }
    .goal { border-left: 3px solid #60A5FA; border-radius: 12px; background: #11131A; padding: 14px 18px; margin-bottom: 20px; font-size: 18px; font-weight: 600; }
    .btn { background: #60A5FA; color: #000000; border: 1px solid #60A5FA; border-radius: 9999px; padding: 12px 22px; font-size: 15px; font-weight: 700; cursor: pointer; min-height: 44px; }
    .btn-sec { background: transparent; color: #FAFAFA; border: 1px solid #2A2F3D; border-radius: 9999px; padding: 10px 18px; font-size: 14px; font-weight: 600; cursor: pointer; min-height: 44px; margin-right: 8px; }
    .stage-wrap { position: relative; border: 1px solid #2A2F3D; border-radius: 16px; overflow: hidden; background: #000000; cursor: crosshair; }
    .stage-wrap img { display: block; width: 100%; height: auto; }
    .pin { position: absolute; width: 28px; height: 28px; margin: -14px 0 0 -14px; border-radius: 999px; background: #4ADE80; color: #000000; font-weight: 700; font-family: monospace; font-size: 13px; display: flex; align-items: center; justify-content: center; border: 2px solid #000000; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 18px; margin-top: 20px; }
    .hidden { display: none; }
  </style>
</head>
<body>
  <main class="shell">
    <span class="badge" id="step-badge">REAL HUMAN EVIDENCE · COUNTERBALANCED FIRST-CLICK TEST</span>
    <h1 id="headline">Help compare two screen designs</h1>
    <p id="sub">You will see Option 1 and Option 2 in randomized blinded order. Click once where you expect the target action.</p>
    <div class="goal" id="goal-box">Goal: ${escHtml(spec.visitorGoal)}</div>

    <div id="view-start">
      <button type="button" class="btn" id="start-btn">Start Blinded Test (Option 1)</button>
    </div>

    <div id="view-stage" class="hidden">
      <p><strong id="stage-title">Option 1</strong> — Click once directly on the image where you would go first.</p>
      <div class="stage-wrap" id="click-target" role="button" tabindex="0" aria-label="Mockup click area">
        <img id="stage-img" alt="Blinded design option" />
      </div>
    </div>

    <div id="view-done" class="hidden">
      <h2>Recorded (Real Human Evidence · N=1)</h2>
      <p id="summary-line"></p>
      <div style="margin: 14px 0 20px;">
        <span style="display:block; margin-bottom:8px; color:#D6DBE4;">Which design felt clearer?</span>
        <button type="button" class="btn-sec" onclick="pickPref('A')">Prefer ${escHtml(spec.variantA.label)}</button>
        <button type="button" class="btn-sec" onclick="pickPref('B')">Prefer ${escHtml(spec.variantB.label)}</button>
        <button type="button" class="btn-sec" onclick="pickPref('tie')">No preference</button>
      </div>
      <div class="grid">
        <div>
          <p><strong id="res-a-label"></strong></p>
          <div class="stage-wrap"><img id="res-img-a" alt="Version A click pin" /><div class="pin" id="pin-a">1</div></div>
        </div>
        <div>
          <p><strong id="res-b-label"></strong></p>
          <div class="stage-wrap"><img id="res-img-b" alt="Version B click pin" /><div class="pin" id="pin-b">2</div></div>
        </div>
      </div>
    </div>
  </main>
  <script>
    const DATA = ${safePayload};
    const order = Math.random() < 0.5 ? 'AB' : 'BA';
    const seq = order === 'AB'
      ? [{ id: 'A', img: DATA.imgA, label: DATA.labelA }, { id: 'B', img: DATA.imgB, label: DATA.labelB }]
      : [{ id: 'B', img: DATA.imgB, label: DATA.labelB }, { id: 'A', img: DATA.imgA, label: DATA.labelA }];
    let idx = 0, t0 = 0;
    const clicks = {};
    const $ = (id) => document.getElementById(id);

    function showStage(i) {
      idx = i;
      $('view-start').classList.add('hidden');
      $('view-stage').classList.remove('hidden');
      $('stage-title').textContent = 'Option ' + (i + 1) + ' of 2 (Blinded Order: ' + order + ')';
      $('stage-img').src = seq[i].img;
      t0 = performance.now();
    }

    $('start-btn').addEventListener('click', () => showStage(0));
    $('click-target').addEventListener('click', (e) => {
      const rect = $('stage-img').getBoundingClientRect();
      const xPct = Math.max(0, Math.min(100, Math.round(((e.clientX - rect.left) / Math.max(1, rect.width)) * 1000) / 10));
      const yPct = Math.max(0, Math.min(100, Math.round(((e.clientY - rect.top) / Math.max(1, rect.height)) * 1000) / 10));
      clicks[seq[idx].id] = { timeMs: Math.max(1, Math.round(performance.now() - t0)), xPct, yPct };
      if (idx === 0) { showStage(1); } else { finish(); }
    });

    function finish() {
      $('view-stage').classList.add('hidden');
      $('view-done').classList.remove('hidden');
      $('res-img-a').src = DATA.imgA;
      $('res-img-b').src = DATA.imgB;
      $('res-a-label').textContent = DATA.labelA + ' — ' + clicks.A.timeMs + ' ms (' + clicks.A.xPct + '%, ' + clicks.A.yPct + '%)';
      $('res-b-label').textContent = DATA.labelB + ' — ' + clicks.B.timeMs + ' ms (' + clicks.B.xPct + '%, ' + clicks.B.yPct + '%)';
      $('pin-a').style.left = clicks.A.xPct + '%'; $('pin-a').style.top = clicks.A.yPct + '%';
      $('pin-b').style.left = clicks.B.xPct + '%'; $('pin-b').style.top = clicks.B.yPct + '%';
      $('summary-line').textContent = 'Blinded order ' + order + ': ' + DATA.labelA + ' (' + clicks.A.timeMs + ' ms) vs. ' + DATA.labelB + ' (' + clicks.B.timeMs + ' ms).';
    }
    window.pickPref = (p) => { $('summary-line').textContent += ' Preferred: ' + p + '.'; };
  </script>
</body>
</html>`;
}

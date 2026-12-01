export interface ProofCardFindingItem {
  side: 'A' | 'B';
  sideLabel: string;
  severity: string;
  title: string;
  wcagId?: string;
  wcagTitle?: string;
  wcagUrl?: string;
  fileLine?: string;
  codeFix?: string;
  caughtBeyondStaticScanners?: boolean;
}

export interface ProofCardSideData {
  label: string;
  url: string;
  totalIssueCount: number;
  accessibilityIssueCount: number;
  uxIssueCount: number;
  caughtBeyondCount: number;
  responseMs: number | null;
  pageBytes: number | null;
  screenshotUrl?: string;
}

export interface ProofCardSummaryInput {
  auditModeLabel: string;
  verdictHeadline: string;
  verdictSummary: string;
  userGoal?: string;
  a11yTreeSummary?: string;
  siteA: ProofCardSideData;
  siteB: ProofCardSideData;
  findings: ProofCardFindingItem[];
}

function fmtMs(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '—';
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`;
}

function fmtBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return '—';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

export function buildMarkdownPrSummary(input: ProofCardSummaryInput): string {
  const { siteA, siteB, findings } = input;
  const lines: string[] = [
    `## ProofLab A/B Check — ${input.verdictHeadline}`,
    '',
    `- **Engine:** ${input.auditModeLabel}`,
    ...(input.userGoal ? [`- **Visitor Goal:** ${input.userGoal}`] : []),
    `- **Classification:** Automated Check · Zero Fake UX Scores (\`isHumanUsabilityEvidence: false\`)`,
    '',
    '| Metric | ' + siteA.label + ' | ' + siteB.label + ' |',
    '|---|---:|---:|',
    `| URL | ${siteA.url} | ${siteB.url} |`,
    `| Total Issues | ${siteA.totalIssueCount} | ${siteB.totalIssueCount} |`,
    `| Accessibility (WCAG 2.2 AA) | ${siteA.accessibilityIssueCount} | ${siteB.accessibilityIssueCount} |`,
    `| Caught Beyond Lighthouse/Axe | ${siteA.caughtBeyondCount} | ${siteB.caughtBeyondCount} |`,
    `| Response / LCP Time | ${fmtMs(siteA.responseMs)} | ${fmtMs(siteB.responseMs)} |`,
    `| Page Size | ${fmtBytes(siteA.pageBytes)} | ${fmtBytes(siteB.pageBytes)} |`,
    '',
  ];

  if (input.a11yTreeSummary) {
    lines.push(`**Accessibility Tree Diff:** ${input.a11yTreeSummary}`, '');
  }

  if (findings.length > 0) {
    lines.push('### Top Findings & Fixes', '');
    for (const f of findings.slice(0, 8)) {
      const beyondTag = f.caughtBeyondStaticScanners
        ? ' `[Caught Beyond Lighthouse/Axe]`'
        : '';
      const wcagPart = f.wcagId
        ? f.wcagUrl
          ? ` · [WCAG ${f.wcagId} ${f.wcagTitle ?? ''}](${f.wcagUrl})`
          : ` · WCAG ${f.wcagId}`
        : '';
      const filePart = f.fileLine ? ` · \`${f.fileLine}\`` : '';
      lines.push(`- **[${f.sideLabel}] [${f.severity.toUpperCase()}]** ${f.title}${beyondTag}${wcagPart}${filePart}`);
      if (f.codeFix) {
        lines.push('', '```html', f.codeFix, '```', '');
      }
    }
  } else {
    lines.push('_0 automated issues flagged on either version._', '');
  }

  lines.push(
    '> _Note: Automated checks do not substitute for real human testing._',
  );

  return lines.join('\n');
}

function readToken(name: string, fallback: string): string {
  if (typeof window === 'undefined' || typeof getComputedStyle !== 'function') {
    return fallback;
  }
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return value || fallback;
}

async function loadImageSafe(url?: string): Promise<HTMLImageElement | null> {
  if (!url || typeof Image === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 2,
): number {
  const words = text.split(/\s+/);
  let line = '';
  let linesDrawn = 0;

  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y + linesDrawn * lineHeight);
      linesDrawn += 1;
      line = word;
      if (linesDrawn >= maxLines) {
        return y + linesDrawn * lineHeight;
      }
    } else {
      line = test;
    }
  }
  if (line && linesDrawn < maxLines) {
    ctx.fillText(line, x, y + linesDrawn * lineHeight);
    linesDrawn += 1;
  }
  return y + linesDrawn * lineHeight;
}

/**
 * Traces a rectangle with optional per-corner radii `[tl, tr, br, bl]` for Apple-style Proof Cards.
 */
function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radii: number | [number, number, number, number],
): void {
  const [tl, tr, br, bl] =
    typeof radii === 'number' ? [radii, radii, radii, radii] : radii;
  ctx.beginPath();
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  if (tr > 0) ctx.quadraticCurveTo(x + w, y, x + w, y + tr);
  ctx.lineTo(x + w, y + h - br);
  if (br > 0) ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
  ctx.lineTo(x + bl, y + h);
  if (bl > 0) ctx.quadraticCurveTo(x, y + h, x, y + h - bl);
  ctx.lineTo(x, y + tl);
  if (tl > 0) ctx.quadraticCurveTo(x, y, x + tl, y);
  ctx.closePath();
}

export async function renderProofCardDataUrl(
  input: ProofCardSummaryInput,
): Promise<string> {
  const width = 1200;
  const height = 675;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable in this browser.');
  }

  // Palette read strictly from AMOLED CSS tokens
  const cCanvas = readToken('--pl-canvas', 'rgb(0, 0, 0)');
  const cSurface = readToken('--pl-surface', 'rgb(10, 11, 15)');
  const cRule = readToken('--pl-rule', 'rgb(42, 47, 61)');
  const cInk = readToken('--pl-ink', 'rgb(250, 250, 250)');
  const cMuted = readToken('--pl-ink-muted', 'rgb(169, 178, 195)');
  const cAccent = readToken('--pl-accent', 'rgb(96, 165, 250)');
  const cSuccess = readToken('--pl-signal-success', 'rgb(74, 222, 128)');
  const cError = readToken('--pl-signal-error', 'rgb(255, 107, 107)');
  const cWarn = readToken('--pl-signal-warning', 'rgb(247, 201, 72)');
  const fontSans = readToken('--pl-font-sans', 'sans-serif');
  const fontMono = readToken('--pl-font-mono', 'monospace');

  // Background
  ctx.fillStyle = cCanvas;
  ctx.fillRect(0, 0, width, height);

  // Top band (concentric top corners inside 20px outer frame)
  ctx.fillStyle = cSurface;
  traceRoundedRect(ctx, 25, 25, width - 50, 134, [19, 19, 0, 0]);
  ctx.fill();

  // Outer frame
  ctx.strokeStyle = cRule;
  ctx.lineWidth = 2;
  traceRoundedRect(ctx, 24, 24, width - 48, height - 48, 20);
  ctx.stroke();

  ctx.strokeStyle = cRule;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(24, 160);
  ctx.lineTo(width - 24, 160);
  ctx.stroke();

  ctx.fillStyle = cAccent;
  ctx.font = `600 13px ${fontMono}`;
  ctx.fillText('PROOFLAB 3.0 · AUTOMATED A/B PROOF CARD', 52, 58);

  ctx.fillStyle = cInk;
  ctx.font = `700 30px ${fontSans}`;
  drawWrappedText(ctx, input.verdictHeadline, 52, 98, width - 104, 34, 1);

  ctx.fillStyle = cMuted;
  ctx.font = `400 16px ${fontSans}`;
  drawWrappedText(ctx, input.verdictSummary, 52, 130, width - 104, 22, 1);

  // Two side-by-side panels (Version A & Version B)
  const [imgA, imgB] = await Promise.all([
    loadImageSafe(input.siteA.screenshotUrl),
    loadImageSafe(input.siteB.screenshotUrl),
  ]);

  const cardTop = 182;
  const cardWidth = 538;
  const cardHeight = 408;

  const drawSideCard = (
    x: number,
    side: 'A' | 'B',
    data: ProofCardSideData,
    img: HTMLImageElement | null,
    isLowerIssueSide: boolean,
  ) => {
    ctx.fillStyle = cSurface;
    traceRoundedRect(ctx, x, cardTop, cardWidth, cardHeight, 16);
    ctx.fill();
    ctx.strokeStyle = isLowerIssueSide ? cSuccess : cRule;
    ctx.lineWidth = isLowerIssueSide ? 2 : 1;
    traceRoundedRect(ctx, x, cardTop, cardWidth, cardHeight, 16);
    ctx.stroke();

    ctx.fillStyle = cAccent;
    ctx.font = `600 13px ${fontMono}`;
    ctx.fillText(`VERSION ${side} · ${data.label.toUpperCase()}`, x + 22, cardTop + 34);

    ctx.fillStyle = cMuted;
    ctx.font = `400 13px ${fontMono}`;
    ctx.fillText(
      data.url.length > 52 ? `${data.url.slice(0, 49)}...` : data.url,
      x + 22,
      cardTop + 56,
    );

    // Big KPI metrics row
    const metrics = [
      { k: 'ISSUES', v: String(data.totalIssueCount), color: data.totalIssueCount === 0 ? cSuccess : cError },
      { k: 'A11Y (WCAG)', v: String(data.accessibilityIssueCount), color: cInk },
      { k: 'BEYOND AXE', v: String(data.caughtBeyondCount), color: data.caughtBeyondCount > 0 ? cWarn : cInk },
      { k: 'RESPONSE', v: fmtMs(data.responseMs), color: cInk },
    ];
    metrics.forEach((m, idx) => {
      const mx = x + 22 + idx * 126;
      ctx.fillStyle = cMuted;
      ctx.font = `600 11px ${fontMono}`;
      ctx.fillText(m.k, mx, cardTop + 92);
      ctx.fillStyle = m.color;
      ctx.font = `700 26px ${fontSans}`;
      ctx.fillText(m.v, mx, cardTop + 124);
    });

    // Optional screenshot thumbnail OR top findings summary
    if (img) {
      const thumbY = cardTop + 148;
      const thumbW = cardWidth - 44;
      const thumbH = 236;
      ctx.save();
      traceRoundedRect(ctx, x + 22, thumbY, thumbW, thumbH, 12);
      ctx.fillStyle = cCanvas;
      ctx.fill();
      ctx.clip();
      const scale = Math.min(thumbW / img.width, thumbH / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, x + 22 + (thumbW - dw) / 2, thumbY, dw, dh);
      ctx.restore();
      ctx.strokeStyle = cRule;
      ctx.lineWidth = 1;
      traceRoundedRect(ctx, x + 22, thumbY, thumbW, thumbH, 12);
      ctx.stroke();
    } else {
      const sideFindings = input.findings.filter((f) => f.side === side).slice(0, 4);
      ctx.strokeStyle = cRule;
      ctx.beginPath();
      ctx.moveTo(x + 22, cardTop + 146);
      ctx.lineTo(x + cardWidth - 22, cardTop + 146);
      ctx.stroke();

      ctx.fillStyle = cInk;
      ctx.font = `600 13px ${fontSans}`;
      ctx.fillText(
        sideFindings.length === 0
          ? '0 automated issues detected on this version.'
          : 'Top flagged checks:',
        x + 22,
        cardTop + 174,
      );

      let cy = cardTop + 206;
      for (const item of sideFindings) {
        ctx.fillStyle =
          item.severity === 'critical' || item.severity === 'serious'
            ? cError
            : cWarn;
        ctx.font = `600 12px ${fontMono}`;
        ctx.fillText(`[${item.severity.toUpperCase()}]`, x + 22, cy);
        ctx.fillStyle = cInk;
        ctx.font = `400 14px ${fontSans}`;
        cy = drawWrappedText(ctx, item.title, x + 114, cy, cardWidth - 138, 19, 2);
        cy += 16;
      }
    }
  };

  drawSideCard(
    48,
    'A',
    input.siteA,
    imgA,
    input.siteA.totalIssueCount < input.siteB.totalIssueCount,
  );
  drawSideCard(
    614,
    'B',
    input.siteB,
    imgB,
    input.siteB.totalIssueCount < input.siteA.totalIssueCount,
  );

  // Epistemic footer bar
  ctx.fillStyle = cInk;
  ctx.font = `600 13px ${fontMono}`;
  ctx.fillText(
    'Automated Check · Zero Fake UX Scores · prooflab.pages.dev',
    48,
    height - 46,
  );
  ctx.fillStyle = cMuted;
  ctx.font = `400 13px ${fontSans}`;
  ctx.fillText(
    'Automated checks do not substitute for real human testing.',
    width - 420,
    height - 46,
  );

  return canvas.toDataURL('image/png');
}

export async function downloadProofCardPng(
  input: ProofCardSummaryInput,
): Promise<void> {
  const dataUrl = await renderProofCardDataUrl(input);
  const anchor = document.createElement('a');
  anchor.href = dataUrl;
  anchor.download = `prooflab-proof-card-${new Date().toISOString().slice(0, 10)}.png`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

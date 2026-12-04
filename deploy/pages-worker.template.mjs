const PAGES_SHA = "__PROOFLAB_PAGES_SHA__";
const RAW_BASE = "https://raw.githubusercontent.com/RitvikChunamari/ProofLab/" + PAGES_SHA;
const EDGE_PREFIX = "/__edge_v5/" + PAGES_SHA.slice(0, 8) + "/";
const SPA_ROUTES = new Set(["/", "/presentation", "/results", "/audits", "/click-test"]);

const MIME_BY_EXT = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  json: "application/json; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  ico: "image/x-icon",
  woff: "font/woff",
  woff2: "font/woff2",
  txt: "text/plain; charset=utf-8",
};

const WCAG = {
  "1.1.1": { id: "1.1.1", title: "Non-text Content", level: "A", url: "https://www.w3.org/WAI/WCAG22/Understanding/non-text-content.html" },
  "1.3.1": { id: "1.3.1", title: "Info and Relationships", level: "A", url: "https://www.w3.org/WAI/WCAG22/Understanding/info-and-relationships.html" },
  "1.4.4": { id: "1.4.4", title: "Resize Text", level: "AA", url: "https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html" },
  "2.1.2": { id: "2.1.2", title: "No Keyboard Trap", level: "A", url: "https://www.w3.org/WAI/WCAG22/Understanding/no-keyboard-trap.html" },
  "2.4.1": { id: "2.4.1", title: "Bypass Blocks", level: "A", url: "https://www.w3.org/WAI/WCAG22/Understanding/bypass-blocks.html" },
  "2.4.2": { id: "2.4.2", title: "Page Titled", level: "A", url: "https://www.w3.org/WAI/WCAG22/Understanding/page-titled.html" },
  "2.4.4": { id: "2.4.4", title: "Link Purpose (In Context)", level: "A", url: "https://www.w3.org/WAI/WCAG22/Understanding/link-purpose-in-context.html" },
  "3.1.1": { id: "3.1.1", title: "Language of Page", level: "A", url: "https://www.w3.org/WAI/WCAG22/Understanding/language-of-page.html" },
  "3.2.4": { id: "3.2.4", title: "Consistent Identification", level: "AA", url: "https://www.w3.org/WAI/WCAG22/Understanding/consistent-identification.html" },
  "4.1.2": { id: "4.1.2", title: "Name, Role, Value", level: "A", url: "https://www.w3.org/WAI/WCAG22/Understanding/name-role-value.html" },
  "bp": { id: "Best Practice", title: "Usability & Semantics Hygiene", level: "Best Practice", url: "https://www.w3.org/WAI/WCAG22/quickref/" },
};

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function isDisallowedHostname(rawHost) {
  const host = rawHost.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return true;
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) return true;

  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  if (host === "::1" || host.startsWith("fe80:") || host.startsWith("fc") || host.startsWith("fd")) {
    return true;
  }
  return false;
}

function validatePublicHttpUrl(raw, label) {
  let parsed;
  try {
    parsed = new URL(String(raw || "").trim());
  } catch {
    return { ok: false, error: label + " is not a valid web address." };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, error: label + " must start with https:// or http://." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: label + " must not contain embedded credentials." };
  }
  if (isDisallowedHostname(parsed.hostname)) {
    return {
      ok: false,
      error: label + " points to a private or localhost address (" + parsed.hostname + "), which cannot be reached from the public cloud.",
      hint: "For localhost sites, connect ProofLab MCP to your AI coding assistant or run 'npx prooflab dashboard' locally.",
    };
  }
  return { ok: true, url: parsed };
}

function stripTags(html) {
  return String(html || "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function inspectHtmlSite(label, urlObj, statusCode, responseMs, html) {
  const byteLength = new TextEncoder().encode(html).byteLength;
  const findings = [];
  let accessibilityIssueCount = 0;
  let uxIssueCount = 0;

  const htmlTag = html.match(/<html\b([^>]*)>/i)?.[1] || "";
  if (!/\blang\s*=\s*["']?[a-z]{2}/i.test(htmlTag)) {
    accessibilityIssueCount += 1;
    findings.push({
      id: "edge-html-lang",
      ruleId: "html-has-lang",
      severity: "serious",
      category: "accessibility",
      title: "Page language is missing (<html lang>)",
      whyItMatters: "Screen readers need the page language to pronounce words accurately.",
      howToFix: "Add lang=\"en\" (or your site's language code) to the opening <html> tag.",
      wcagCriterion: WCAG["3.1.1"],
      codeFix: "<html lang=\"en\">",
    });
  }

  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const titleText = titleMatch ? stripTags(titleMatch[1]) : "";
  if (!titleText) {
    accessibilityIssueCount += 1;
    findings.push({
      id: "edge-doc-title",
      ruleId: "document-title",
      severity: "serious",
      category: "accessibility",
      title: "Page title is missing or empty (<title>)",
      whyItMatters: "Visitors switching browser tabs or using screen readers cannot identify the page.",
      howToFix: "Add a clear, specific <title> inside <head>.",
      wcagCriterion: WCAG["2.4.2"],
      codeFix: "<title>Your Page Name — Brand</title>",
    });
  }

  if (!/<meta\b[^>]*name\s*=\s*["']?viewport["']?[^>]*>/i.test(html)) {
    uxIssueCount += 1;
    findings.push({
      id: "edge-mobile-viewport",
      ruleId: "meta-viewport",
      severity: "serious",
      category: "mobile",
      title: "Missing mobile viewport setting",
      whyItMatters: "Phones shrink desktop layouts into tiny, hard-to-read pages without a viewport tag.",
      howToFix: "Add <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" /> inside <head>.",
      wcagCriterion: WCAG["1.4.4"],
      codeFix: "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />",
    });
  }

  if (!/<main\b/i.test(html) && !/role\s*=\s*["']main["']/i.test(html)) {
    accessibilityIssueCount += 1;
    findings.push({
      id: "edge-main-landmark",
      ruleId: "landmark-one-main",
      severity: "moderate",
      category: "accessibility",
      title: "Missing <main> landmark region",
      whyItMatters: "Keyboard and screen-reader users rely on <main> to jump directly to core content.",
      howToFix: "Wrap your primary page content in one <main> element.",
      wcagCriterion: WCAG["1.3.1"],
      codeFix: "<main id=\"main-content\">\n  <!-- Primary content -->\n</main>",
    });
  }

  const bodyTextLower = stripTags(html).toLowerCase();
  if (!/href\s*=\s*["']#[^"']+["'][^>]*>[^<]*(skip|main)/i.test(html) && !bodyTextLower.includes("skip to")) {
    accessibilityIssueCount += 1;
    findings.push({
      id: "edge-skip-link",
      ruleId: "missing_skip_link",
      severity: "moderate",
      category: "accessibility",
      title: "No skip-to-content link before navigation",
      whyItMatters: "Keyboard users have to Tab past every top nav item on every page load.",
      howToFix: "Place an accessible skip link as the first focusable link targeting #main-content.",
      wcagCriterion: WCAG["2.4.1"],
      codeFix: "<a href=\"#main-content\" class=\"skip-link\">Skip to main content</a>",
    });
  }

  const h1Count = (html.match(/<h1\b/gi) || []).length;
  if (h1Count === 0) {
    uxIssueCount += 1;
    findings.push({
      id: "edge-missing-h1",
      ruleId: "heading-order",
      severity: "moderate",
      category: "clarity",
      title: "No clear main headline (<h1>) found",
      whyItMatters: "First-time visitors scan the main headline immediately to know what the page offers.",
      howToFix: "Include one prominent <h1> headline above the fold summarizing the page value.",
      wcagCriterion: WCAG["1.3.1"],
      codeFix: "<h1>Clear summary of what this page does</h1>",
    });
  }

  const buttons = html.match(/<button\b[^>]*>[\s\S]*?<\/button>/gi) || [];
  let unlabeledButtons = 0;
  for (const btn of buttons) {
    const hasAria = /\baria-label(?:ledby)?\s*=\s*["'][^"']+["']/i.test(btn);
    const visibleText = stripTags(btn.replace(/^<button\b[^>]*>|<\/button>$/gi, ""));
    if (!hasAria && !visibleText) unlabeledButtons += 1;
  }
  if (unlabeledButtons > 0) {
    accessibilityIssueCount += 1;
    findings.push({
      id: "edge-unlabeled-buttons",
      ruleId: "button-name",
      severity: "critical",
      category: "accessibility",
      title: unlabeledButtons + " icon button(s) have no readable label",
      whyItMatters: "Screen readers announce icon-only buttons as blank \"button\", blocking key actions.",
      howToFix: "Add visible text or an aria-label describing what each button does.",
      detail: unlabeledButtons + " button(s)",
      wcagCriterion: WCAG["4.1.2"],
      codeFix: "<button type=\"button\" aria-label=\"Open navigation menu\">...</button>",
    });
  }

  const imgs = html.match(/<img\b[^>]*>/gi) || [];
  let missingAlt = 0;
  for (const img of imgs) {
    if (!/\balt\s*=/i.test(img)) missingAlt += 1;
  }
  if (missingAlt > 0) {
    accessibilityIssueCount += 1;
    findings.push({
      id: "edge-missing-alt",
      ruleId: "image-alt",
      severity: "serious",
      category: "accessibility",
      title: missingAlt + " image(s) missing alt descriptions",
      whyItMatters: "Visitors using assistive tools or slow connections miss visual context when images lack alt text.",
      howToFix: "Add concise alt=\"...\" descriptions to informational images (or alt=\"\" for decorative icons).",
      detail: missingAlt + " image(s)",
      wcagCriterion: WCAG["1.1.1"],
      codeFix: "<img src=\"/hero.webp\" alt=\"Product overview screenshot\" />",
    });
  }

  const dialogs = html.match(/<(?:dialog\b[^>]*|[^>]*role\s*=\s*["'](?:dialog|alertdialog)["'][^>]*)>/gi) || [];
  const incompleteDialogs = dialogs.filter((tag) => {
    const hasName = /aria-label(?:ledby)?\s*=/i.test(tag);
    const hasModal = /^<dialog/i.test(tag) || /aria-modal\s*=\s*["']true["']/i.test(tag);
    return !hasName || !hasModal;
  });
  if (incompleteDialogs.length > 0) {
    uxIssueCount += 1;
    findings.push({
      id: "edge-modal-markup",
      ruleId: "modal_keyboard_trap",
      severity: "serious",
      category: "clarity",
      caughtBeyondStaticScanners: true,
      title: incompleteDialogs.length + " modal/dialog element(s) missing aria-modal or label semantics",
      whyItMatters: "Without aria-modal=\"true\", an accessible name, Escape close, and focus restoration, keyboard users can escape behind open overlays.",
      howToFix: "Use native <dialog>.showModal() or set role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"...\" with Escape handling.",
      wcagCriterion: WCAG["2.1.2"],
      codeFix: "<div role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"dialog-title\">...</div>",
    });
  }

  const promoMatches = [];
  const promoRe = /(?:save|get|up\s+to|enjoy)\s+(\d{1,2})%|(\d{1,2})%\s*(?:off|discount|savings)\b/gi;
  let m;
  const bodyPlain = stripTags(html);
  while ((m = promoRe.exec(bodyPlain)) !== null) {
    const pct = Number(m[1] || m[2]);
    if (Number.isFinite(pct) && !promoMatches.some((x) => x.pct === pct)) {
      promoMatches.push({ pct, phrase: m[0].trim() });
    }
  }
  if (promoMatches.length >= 2) {
    uxIssueCount += 1;
    const summaryClaims = promoMatches.slice(0, 3).map((x) => "\"" + x.phrase + "\"").join(" vs ");
    findings.push({
      id: "edge-contradictory-copy",
      ruleId: "contradictory_copy_claim",
      severity: "serious",
      category: "clarity",
      caughtBeyondStaticScanners: true,
      title: "Conflicting discount claims detected (" + summaryClaims + ")",
      whyItMatters: "Visitors hesitate or distrust pricing when headings and badges display contradictory savings claims.",
      howToFix: "Align all visible promotional copy around one verified discount percentage.",
      detail: summaryClaims,
      wcagCriterion: WCAG["3.2.4"],
      codeFix: "<span>Save " + promoMatches[0].pct + "% on annual billing</span>",
    });
  }

  if (responseMs > 1200) {
    uxIssueCount += 1;
    findings.push({
      id: "edge-slow-response",
      ruleId: "lab_lcp_above_target",
      severity: "moderate",
      category: "performance",
      title: "Slow server response (" + Math.round(responseMs) + " ms)",
      whyItMatters: "Pages taking over 1.2s before first paint feel sluggish on mobile networks.",
      howToFix: "Enable edge caching, pre-render static HTML, or reduce server TTFB.",
      detail: Math.round(responseMs) + " ms",
      wcagCriterion: WCAG["bp"],
      codeFix: "<link rel=\"preload\" as=\"image\" href=\"/hero.webp\" fetchpriority=\"high\" />",
    });
  }

  const caughtBeyondStaticScannersCount = findings.filter((f) => f.caughtBeyondStaticScanners === true).length;

  return {
    label,
    url: urlObj.toString(),
    statusCode,
    responseMs: Math.round(responseMs),
    pageBytes: byteLength,
    accessibilityIssueCount,
    uxIssueCount,
    caughtBeyondStaticScannersCount,
    totalIssueCount: findings.length,
    highlights: [
      "HTTP " + statusCode + " in " + Math.round(responseMs) + " ms (" + Math.round(byteLength / 1024) + " KB HTML)",
      accessibilityIssueCount + " WCAG 2.2 AA accessibility " + (accessibilityIssueCount === 1 ? "issue" : "issues"),
      uxIssueCount + " mobile, modal & clarity " + (uxIssueCount === 1 ? "issue" : "issues") + (caughtBeyondStaticScannersCount > 0 ? " (" + caughtBeyondStaticScannersCount + " caught beyond Lighthouse/Axe)" : ""),
    ],
    findings,
  };
}

async function fetchPublicSiteForAudit(urlObj, selfOrigin) {
  const started = Date.now();
  if (urlObj.origin === selfOrigin) {
    const assetRes = await fetch(RAW_BASE + "/index.html");
    const text = await assetRes.text();
    return { statusCode: assetRes.status, responseMs: Math.max(1, Date.now() - started), html: text };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(urlObj.toString(), {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent": "ProofLab-AB-Auditor/3.0 (+https://prooflab.pages.dev)",
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
      },
    });
    const text = await res.text();
    return {
      statusCode: res.status,
      responseMs: Math.max(1, Date.now() - started),
      html: text.slice(0, 600000),
    };
  } finally {
    clearTimeout(timer);
  }
}

export default {
  async fetch(request, _env, ctx) {
    const reqUrl = new URL(request.url);
    const pathname = reqUrl.pathname;

    if (pathname === "/api/prooflab/audits" && request.method === "GET") {
      return jsonResponse(200, { schemaVersion: "2.0", mode: "public-edge", runs: [] });
    }

    if (pathname === "/api/prooflab/audit-ab") {
      if (request.method !== "POST") {
        return jsonResponse(405, { error: "Method not allowed. Use POST." });
      }
      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse(400, { error: "Request body must be valid JSON." });
      }

      const checkA = validatePublicHttpUrl(body?.urlA, "Version A URL");
      if (!checkA.ok) return jsonResponse(400, { error: checkA.error, hint: checkA.hint });
      const checkB = validatePublicHttpUrl(body?.urlB, "Version B URL");
      if (!checkB.ok) return jsonResponse(400, { error: checkB.error, hint: checkB.hint });

      const labelA = String(body?.labelA || "Version A").trim().slice(0, 60) || "Version A";
      const labelB = String(body?.labelB || "Version B").trim().slice(0, 60) || "Version B";
      const userGoal = typeof body?.userGoal === "string" && body.userGoal.trim() ? body.userGoal.trim() : undefined;

      try {
        const [resA, resB] = await Promise.all([
          fetchPublicSiteForAudit(checkA.url, reqUrl.origin),
          fetchPublicSiteForAudit(checkB.url, reqUrl.origin),
        ]);
        const siteA = inspectHtmlSite(labelA, checkA.url, resA.statusCode, resA.responseMs, resA.html);
        const siteB = inspectHtmlSite(labelB, checkB.url, resB.statusCode, resB.responseMs, resB.html);

        const verdict =
          siteB.totalIssueCount < siteA.totalIssueCount
            ? "B_FEWER_ISSUES"
            : siteA.totalIssueCount < siteB.totalIssueCount
              ? "A_FEWER_ISSUES"
              : "TIED";
        const verdictHeadline =
          verdict === "B_FEWER_ISSUES"
            ? siteB.label + " has fewer issues (" + siteB.totalIssueCount + " vs. " + siteA.totalIssueCount + ")"
            : verdict === "A_FEWER_ISSUES"
              ? siteA.label + " has fewer issues (" + siteA.totalIssueCount + " vs. " + siteB.totalIssueCount + ")"
              : "Both versions have the same issue count (" + siteA.totalIssueCount + " each)";

        return jsonResponse(200, {
          schemaVersion: "2.0",
          auditMode: "edge-html",
          auditModeLabel: "Live Edge Check (HTML, WCAG 2.2, Contradictory Copy & Mobile)",
          comparedAtIso: new Date().toISOString(),
          userGoal,
          verdict,
          verdictHeadline,
          verdictSummary:
            "Checked HTML structure, WCAG 2.2 attributes, modal semantics, contradictory offer copy, mobile viewport readiness, and server response time on both links. Connect ProofLab MCP to your AI coding assistant for full Playwright + Axe behavioral trap checks and screenshot pins.",
          epistemicNote:
            "Automated checks spot real accessibility, copy, and mobile issues, but never replace real human participants.",
          siteA,
          siteB,
        });
      } catch (err) {
        return jsonResponse(502, {
          error: "Could not fetch one or both URLs from the edge: " + (err instanceof Error ? err.message : String(err)),
          hint: "Ensure both URLs are online and publicly accessible over HTTPS or HTTP.",
        });
      }
    }

    // Serve static SPA from pages-dist with immutable commit cache key
    const assetPath = SPA_ROUTES.has(pathname) ? "/index.html" : pathname;
    const cleanRel = assetPath.replace(/^\/+/, "");
    const cacheUrl = new URL(reqUrl.origin + EDGE_PREFIX + cleanRel);
    const cache = caches.default;
    let cached = await cache.match(cacheUrl);
    if (cached) return cached;

    const upstream = await fetch(RAW_BASE + "/" + cleanRel);
    if (!upstream.ok) {
      if (!cleanRel.includes(".")) {
        const indexRes = await fetch(RAW_BASE + "/index.html");
        const htmlHeaders = new Headers({
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "public, max-age=300",
          "X-Content-Type-Options": "nosniff",
        });
        return new Response(indexRes.body, { status: 200, headers: htmlHeaders });
      }
      return new Response("Not found", { status: 404 });
    }

    const ext = cleanRel.split(".").pop()?.toLowerCase() || "";
    const contentType = MIME_BY_EXT[ext] || "application/octet-stream";
    const headers = new Headers({
      "Content-Type": contentType,
      "Cache-Control": cleanRel.startsWith("assets/")
        ? "public, max-age=31536000, immutable"
        : "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    });

    const out = new Response(upstream.body, { status: 200, headers });
    ctx.waitUntil(cache.put(cacheUrl, out.clone()));
    return out;
  },
};

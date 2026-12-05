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

function inspectHtmlSite(label, urlObj, statusCode, responseMs, html, facts) {
  const byteLength = new TextEncoder().encode(html).byteLength;
  const findings = [];
  let accessibilityIssueCount = 0;
  let uxIssueCount = 0;

  const htmlTag = facts ? "" : html.match(/<html\b([^>]*)>/i)?.[1] || "";
  if (!(facts ? facts.hasLang : /\blang\s*=\s*["']?[a-z]{2}/i.test(htmlTag))) {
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

  const titleMatch = facts ? null : html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const titleText = facts ? facts.titleText : titleMatch ? stripTags(titleMatch[1]) : "";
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

  if (!(facts ? facts.hasViewport : /<meta\b[^>]*name\s*=\s*["']?viewport["']?[^>]*>/i.test(html))) {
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

  if (!(facts ? facts.hasMain : /<main\b/i.test(html) || /role\s*=\s*["']main["']/i.test(html))) {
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

  const bodyTextLower = (facts ? facts.plainText : stripTags(html)).toLowerCase();
  if (!(facts ? facts.hasSkipLink : /href\s*=\s*["']#[^"']+["'][^>]*>[^<]*(skip|main)/i.test(html)) && !bodyTextLower.includes("skip to")) {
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

  const h1Count = facts ? facts.h1Count : (html.match(/<h1\b/gi) || []).length;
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

  const buttons = facts ? [] : html.match(/<button\b[^>]*>[\s\S]*?<\/button>/gi) || [];
  let unlabeledButtons = facts ? facts.unlabeledButtons : 0;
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

  const imgs = facts ? [] : html.match(/<img\b[^>]*>/gi) || [];
  let missingAlt = facts ? facts.missingAlt : 0;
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

  const dialogs = facts ? [] : html.match(/<(?:dialog\b[^>]*|[^>]*role\s*=\s*["'](?:dialog|alertdialog)["'][^>]*)>/gi) || [];
  const incompleteDialogs = dialogs.filter((tag) => {
    const hasName = /aria-label(?:ledby)?\s*=/i.test(tag);
    const hasModal = /^<dialog/i.test(tag) || /aria-modal\s*=\s*["']true["']/i.test(tag);
    return !hasName || !hasModal;
  });
  const incompleteDialogCount = facts ? facts.incompleteDialogs : incompleteDialogs.length;
  if (incompleteDialogCount > 0) {
    uxIssueCount += 1;
    findings.push({
      id: "edge-modal-markup",
      ruleId: "modal_keyboard_trap",
      severity: "serious",
      category: "clarity",
      caughtBeyondStaticScanners: true,
      title: incompleteDialogCount + " modal/dialog element(s) missing aria-modal or label semantics",
      whyItMatters: "Without aria-modal=\"true\", an accessible name, Escape close, and focus restoration, keyboard users can escape behind open overlays.",
      howToFix: "Use native <dialog>.showModal() or set role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"...\" with Escape handling.",
      wcagCriterion: WCAG["2.1.2"],
      codeFix: "<div role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"dialog-title\">...</div>",
    });
  }

  const promoMatches = [];
  const promoRe = /(?:save|get|up\s+to|enjoy)\s+(\d{1,2})%|(\d{1,2})%\s*(?:off|discount|savings)\b/gi;
  let m;
  const bodyPlain = facts ? facts.plainText : stripTags(html);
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

const PAGE_AUDIT_LIMITATIONS = [
  "Hosted HTML-only inspection works without a browser extension or local setup.",
  "Fetches one exact URL (following safe redirects), not a whole-site crawl.",
  "Cannot execute JavaScript or inspect client-rendered content.",
  "Cannot test keyboard interactions, focus behavior, or rendered contrast.",
  "Cannot capture screenshots or provide human participant proof.",
  "Findings are automated source observations, not complete WCAG compliance or manually verified behavior.",
];
const PAGE_AUDIT_CHECKS = [
  "HTML language and page title markup",
  "Viewport metadata, main landmark, skip-link and heading markup",
  "Image alt attributes and button label markup",
  "Dialog semantics and potentially inconsistent promotional copy in HTML",
];

class PageAuditError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function validatePageAuditUrl(raw) {
  if (typeof raw !== "string" || !raw.trim() || raw.length > 4096) {
    throw new PageAuditError(400, "Provide one public HTTP or HTTPS page URL.");
  }
  let url;
  try { url = new URL(raw.trim()); } catch {
    throw new PageAuditError(400, "Page URL is not a valid web address.");
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port) {
    throw new PageAuditError(400, "Use HTTP or HTTPS on its default port, without embedded credentials.");
  }
  const host = url.hostname.toLowerCase().replace(/\.+$/, "");
  // Conservatively reject all IPv6 literals, including mapped/translated IPv4.
  // Hostname checks do not pin DNS: rebinding/private DNS resolution remains a
  // platform-dependent risk; this is not a claim of complete SSRF protection.
  if (host.includes(":")) throw new PageAuditError(400, "IPv6 literal URLs are not supported. Use a public hostname.");
  const octets = /^\d+\.\d+\.\d+\.\d+$/.test(host) ? host.split(".").map(Number) : null;
  if (octets) {
    const [a, b, c] = octets;
    if (a === 0 || a === 10 || a === 127 || a >= 224 ||
        (a === 100 && b >= 64 && b <= 127) ||
        (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99))) ||
        (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
        (a === 203 && b === 0 && c === 113)) {
      throw new PageAuditError(400, "Private, local and reserved addresses cannot be audited from the public cloud.");
    }
  } else if (!host.includes(".") || /(?:^|\.)(?:localhost|local|localdomain|internal|intranet|lan|home|corp|test|invalid|example|onion|arpa)$/.test(host)) {
    throw new PageAuditError(400, "Use a publicly accessible hostname, not a local or reserved address.");
  }
  url.hash = "";
  return url;
}

function cancelBody(body) {
  // Do not await cancellation: a remote peer must not hold the error response.
  if (body) void body.cancel().catch(() => {});
}

function abortable(promise, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) { reject(signal.reason); return; }
    signal.addEventListener("abort", abort, { once: true });
    Promise.resolve(promise).then((value) => {
      signal.removeEventListener("abort", abort);
      resolve(value);
    }, (error) => {
      signal.removeEventListener("abort", abort);
      reject(error);
    });
  });
}

async function readBoundedText(body, maxBytes, status, message, signal) {
  if (!body) return "";
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await abortable(reader.read(), signal);
      if (done) return text + decoder.decode();
      size += value.byteLength;
      if (size > maxBytes) throw new PageAuditError(status, message);
      text += decoder.decode(value, { stream: true });
    }
  } catch (err) {
    void reader.cancel().catch(() => {});
    throw err;
  } finally {
    reader.releaseLock();
  }
}

// Linear source tokenizer for the public one-page endpoint. Cursors only move
// forward; closed tags/attributes are consumed once, comments and raw-text
// elements are skipped once. No retrying whole-document regexes, recursive DOM,
// tag-count rejection, or overlapping element-body slices. O(bytes) time/space.
function scanPageHtml(html) {
  const lower = html.replace(/[A-Z]/g, (char) => char.toLowerCase());
  const facts = { hasHtml: false, hasContent: false, hasLang: false, titleText: "", hasViewport: false,
    hasMain: false, hasSkipLink: false, h1Count: 0, unlabeledButtons: 0, missingAlt: 0, incompleteDialogs: 0, plainText: "" };
  const parts = [];
  let inHead = false;
  let button = null;
  let link = null;
  let titleSeen = false;
  const addText = (text, title = false) => {
    parts.push(text);
    if (!title && !inHead && text.replace(/&(?:nbsp|#160|#xa0);/gi, " ").trim()) facts.hasContent = true;
    if (!title && button && text.trim()) button.text = true;
    if (!title && link && /skip|main/i.test(text)) link.text = true;
  };
  let i = 0;
  while (i < html.length) {
    if (html[i] !== "<") {
      const next = html.indexOf("<", i);
      const end = next < 0 ? html.length : next;
      addText(html.slice(i, end)); i = end; continue;
    }
    if (html.startsWith("<!--", i)) {
      const end = html.indexOf("-->", i + 4);
      i = end < 0 ? html.length : end + 3; continue;
    }
    let p = i + 1;
    const closing = html[p] === "/";
    if (closing) p++;
    if (html[p] === "!") {
      const end = html.indexOf(">", p + 1);
      if (lower.startsWith("!doctype html", p)) facts.hasHtml = true;
      i = end < 0 ? html.length : end + 1; continue;
    }
    if (!/[a-z]/i.test(html[p] || "")) { addText("<"); i++; continue; }
    const nameStart = p;
    while (p < html.length && /[a-z0-9:_-]/i.test(html[p])) p++;
    const name = lower.slice(nameStart, p);
    const attrStart = p;
    let quote = "";
    while (p < html.length) {
      const char = html[p];
      if (quote) { if (char === quote) quote = ""; }
      else if (char === "\"" || char === "'") quote = char;
      else if (char === ">" || char === "<") break;
      p++;
    }
    if (p === html.length) break; // Unterminated tag/quote: never retry its suffix.
    if (html[p] === "<") { i = p; continue; } // Recover at next opener, no rescan.
    const end = p;
    i = end + 1;
    if (closing) {
      if (name === "head") inHead = false;
      if (name === "button" && button) {
        if (!button.aria && !button.text) facts.unlabeledButtons++;
        button = null;
      }
      if (name === "a" && link) { if (link.text) facts.hasSkipLink = true; link = null; }
      continue;
    }
    const attrs = new Map();
    p = attrStart;
    while (p < end) {
      while (p < end && /[\s/]/.test(html[p])) p++;
      const start = p;
      while (p < end && !/[\s=/>]/.test(html[p])) p++;
      if (p === start) { p++; continue; }
      const attr = lower.slice(start, p);
      while (p < end && /\s/.test(html[p])) p++;
      let value = "";
      if (html[p] === "=") {
        p++;
        while (p < end && /\s/.test(html[p])) p++;
        const delimiter = html[p] === "\"" || html[p] === "'" ? html[p++] : "";
        const valueStart = p;
        while (p < end && (delimiter ? html[p] !== delimiter : !/\s/.test(html[p]))) p++;
        value = html.slice(valueStart, p);
        if (delimiter && p < end) p++;
      }
      if (!attrs.has(attr)) attrs.set(attr, value);
    }
    if (["html", "head", "body", "title", "main", "h1", "h2", "div", "p", "section", "article", "nav", "button", "img"].includes(name)) facts.hasHtml = true;
    if (name === "head") inHead = true;
    if (name === "body") inHead = false;
    if (name === "html") facts.hasLang ||= /^[a-z]{2}/i.test(attrs.get("lang") || "");
    if (name === "meta" && attrs.get("name")?.toLowerCase() === "viewport") facts.hasViewport = true;
    const role = attrs.get("role")?.toLowerCase();
    if (name === "main" || role === "main") facts.hasMain = true;
    if (name === "h1") facts.h1Count++;
    if (name === "img" && !attrs.has("alt")) facts.missingAlt++;
    const aria = Boolean(attrs.get("aria-label") || attrs.get("aria-labelledby"));
    if (name === "button" && !button) button = { aria, text: false };
    else if (button && aria) button.aria = true;
    if (name === "a" && (attrs.get("href") || "").startsWith("#") && attrs.get("href").length > 1) link = { text: false };
    if ((name === "dialog" || role === "dialog" || role === "alertdialog") &&
        (!(attrs.has("aria-label") || attrs.has("aria-labelledby")) ||
        !(name === "dialog" || attrs.get("aria-modal")?.toLowerCase() === "true"))) facts.incompleteDialogs++;
    if (!inHead && ["img", "input", "button", "video", "audio", "svg", "canvas"].includes(name)) facts.hasContent = true;
    if (["script", "style", "title", "textarea"].includes(name)) {
      // A single raw-text span consumes every unmatched nested opener. Closing
      // candidates are checked with fixed-length names and disjoint whitespace.
      let seek = i;
      let close = -1;
      let after = html.length;
      while ((seek = lower.indexOf("</" + name, seek)) !== -1) {
        let tail = seek + name.length + 2;
        while (tail < html.length && /\s/.test(html[tail])) tail++;
        if (html[tail] === ">") { close = seek; after = tail + 1; break; }
        seek += name.length + 2;
      }
      if (name === "title" && !titleSeen && close >= 0) {
        facts.titleText = html.slice(i, close).replace(/[<>]/g, " ").trim(); titleSeen = true;
        addText(facts.titleText, true);
      } else if (name === "textarea" && close >= 0) addText(html.slice(i, close));
      i = after;
    }
  }
  facts.plainText = parts.join(" ").replace(/\s+/g, " ").trim();
  facts.challenge = ["cf-chl-", "challenge-platform", "verify you are human", "verify that you are human", "checking your browser", "enable javascript and cookies to continue"].some((marker) => lower.includes(marker)) || /^(?:just a moment|access denied)/i.test(facts.titleText);
  return facts;
}

function requireAuditableHtml(html, facts) {
  if (!html.trim() || /^\s*(?:%PDF-|[\[{])/.test(html) ||
      !facts.hasHtml) {
    throw new PageAuditError(422, "This URL did not return usable HTML (it may be empty or a non-HTML document).");
  }
  // Common interstitials are not the requested page; never audit them as success.
  if (facts.challenge) {
    throw new PageAuditError(422, "A bot or security challenge blocked the page. Try a public URL without a challenge or sign-in requirement.");
  }
  if (!facts.hasContent) {
    throw new PageAuditError(422, "The page returned empty HTML or a JavaScript-only shell. This hosted check cannot execute JavaScript.");
  }
}

async function fetchSinglePageHtml(initialUrl, signal) {
  let url = initialUrl;
  for (let hop = 0; hop <= 3; hop++) {
    const response = await abortable(fetch(url.toString(), {
      method: "GET", redirect: "manual", credentials: "omit", signal,
      headers: { Accept: "text/html,application/xhtml+xml;q=0.9", "User-Agent": "ProofLab-HTML-Auditor/1.0" },
    }), signal);
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      cancelBody(response.body);
      const location = response.headers.get("location");
      if (hop === 3 || !location) throw new PageAuditError(502, "The page has too many redirects or an invalid redirect destination.");
      let target;
      try { target = new URL(location, url).toString(); } catch {
        throw new PageAuditError(502, "The page returned an invalid redirect destination.");
      }
      url = validatePageAuditUrl(target);
      continue;
    }
    if (!response.ok) {
      cancelBody(response.body);
      throw new PageAuditError(502, "The page returned an unsuccessful HTTP status. Check that the URL is public and available.");
    }
    const type = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
    if (type !== "text/html" && type !== "application/xhtml+xml") {
      cancelBody(response.body);
      throw new PageAuditError(422, "This URL must return an HTML page, not a PDF, JSON or other document.");
    }
    if (Number(response.headers.get("content-length")) > 600000) {
      cancelBody(response.body);
      throw new PageAuditError(422, "The HTML page exceeds the 600 KB inspection limit.");
    }
    const html = await readBoundedText(response.body, 600000, 422, "The HTML page exceeds the 600 KB inspection limit.", signal);
    const facts = scanPageHtml(html);
    requireAuditableHtml(html, facts);
    return { url, html, facts, status: response.status };
  }
}

// Best-effort per-isolate throttle only: not a global/distributed rate limit.
// CF supplies this header in production; absent-header environments are not
// throttled. No bindings, external storage, keys or paid services are required.
const pageAuditBuckets = new Map();
function pageAuditRateLimited(request) {
  const ip = request.headers.get("CF-Connecting-IP")?.trim().slice(0, 64);
  if (!ip) return false;
  const now = Date.now();
  for (const [key, bucket] of pageAuditBuckets) {
    if (bucket.expires <= now) pageAuditBuckets.delete(key);
  }
  let bucket = pageAuditBuckets.get(ip);
  if (!bucket) {
    if (pageAuditBuckets.size >= 1024) return true;
    bucket = { count: 0, expires: now + 60000 };
    pageAuditBuckets.set(ip, bucket);
  }
  if (bucket.count >= 10) return true;
  bucket.count++;
  return false;
}

async function auditSinglePage(request) {
  if (request.method === "GET") {
    return jsonResponse(200, { mode: "edge-html", checks: PAGE_AUDIT_CHECKS, limitations: PAGE_AUDIT_LIMITATIONS });
  }
  if (request.method !== "POST") return jsonResponse(405, { error: "Method not allowed. Use GET or POST." });
  if (pageAuditRateLimited(request)) {
    cancelBody(request.body);
    return jsonResponse(429, { error: "Too many page checks. Please try again in one minute." });
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new PageAuditError(504, "The HTML check timed out after its 8-second limit.")), 8000);
  try {
    if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
      cancelBody(request.body);
      throw new PageAuditError(415, "Request Content-Type must be application/json.");
    }
    if (Number(request.headers.get("content-length")) > 8192) {
      cancelBody(request.body);
      throw new PageAuditError(413, "Request body exceeds the 8 KiB limit.");
    }
    const rawBody = await readBoundedText(request.body, 8192, 413, "Request body exceeds the 8 KiB limit.", controller.signal);
    let body;
    try { body = JSON.parse(rawBody); } catch {
      throw new PageAuditError(400, "Request body must be valid JSON.");
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new PageAuditError(400, "Request body must be a JSON object containing url.");
    const result = await fetchSinglePageHtml(validatePageAuditUrl(body.url), controller.signal);
    const { url, html } = result;
    const report = inspectHtmlSite("Page", url, result.status, 0, html, result.facts);
    return jsonResponse(200, {
      mode: "edge-html", page: url.toString(),
      checks: PAGE_AUDIT_CHECKS, limitations: PAGE_AUDIT_LIMITATIONS,
      findings: report.findings.filter((finding) => finding.category !== "performance").map((finding) => ({
        id: finding.id, title: "HTML observation: " + finding.title, severity: finding.severity,
        userImpact: finding.whyItMatters, suggestedFix: finding.howToFix,
      })),
      screenshots: [],
    });
  } catch (err) {
    return jsonResponse(err instanceof PageAuditError ? err.status : 502, {
      error: err instanceof PageAuditError ? err.message : "Could not fetch this public HTML page. Check that it is online and accessible without signing in.",
    });
  } finally {
    clearTimeout(timer);
  }
}

export default {
  async fetch(request, _env, ctx) {
    const reqUrl = new URL(request.url);
    const pathname = reqUrl.pathname;

    if (pathname === "/api/prooflab/audit-page") return auditSinglePage(request);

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

    if (pathname.startsWith("/api/prooflab/")) {
      return jsonResponse(404, { error: "Unknown ProofLab API endpoint." });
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

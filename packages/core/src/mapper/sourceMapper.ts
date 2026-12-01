import fs from 'node:fs/promises';
import path from 'node:path';
import type { SourceLocation } from '../types/audit.js';
import { assertPathInsideRoot } from '../security/targetPolicy.js';

const SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  'build',
  '.next',
  '.nuxt',
  '.svelte-kit',
  '.astro',
  '.git',
  '.prooflab',
  'coverage',
  'test-results',
  'playwright-report',
  '.turbo',
  '.cache',
]);

const ALLOWED_EXTENSIONS = new Set([
  '.tsx',
  '.jsx',
  '.ts',
  '.js',
  '.mjs',
  '.vue',
  '.svelte',
  '.astro',
  '.html',
  '.htm',
  '.css',
  '.scss',
]);

const GENERIC_CLASS_NAMES = new Set([
  'btn',
  'button',
  'card',
  'container',
  'content',
  'header',
  'footer',
  'main',
  'nav',
  'active',
  'open',
  'hidden',
  'visible',
  'primary',
  'secondary',
  'flex',
  'grid',
  'row',
  'col',
  'item',
  'title',
  'label',
  'input',
  'text',
  'wrapper',
  'section',
  'box',
  'icon',
  'close',
]);

const MAX_FILES = 250;
const MAX_FILE_BYTES = 256 * 1024;

export interface IndexedSourceFile {
  relativePath: string;
  lines: string[];
  lowerText: string;
}

export interface WorkspaceSourceIndex {
  projectRoot: string;
  files: IndexedSourceFile[];
}

function isSensitiveFilename(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    lower === '.env' ||
    lower.startsWith('.env.') ||
    lower.endsWith('.pem') ||
    lower.endsWith('.key') ||
    lower.endsWith('.p12') ||
    lower.endsWith('.map') ||
    lower === 'package-lock.json' ||
    lower === 'pnpm-lock.yaml' ||
    lower === 'yarn.lock'
  );
}

function filePriorityWeight(relativePath: string): number {
  const lower = relativePath.toLowerCase();
  if (lower.startsWith('src/') || lower.startsWith('app/') || lower.startsWith('pages/')) {
    return 0;
  }
  if (lower.endsWith('.tsx') || lower.endsWith('.jsx') || lower.endsWith('.vue') || lower.endsWith('.svelte') || lower.endsWith('.astro') || lower.endsWith('.html')) {
    return 1;
  }
  return 2;
}

/**
 * Builds a bounded, read-only, path-jailed source index inside projectRoot
 * for mapping runtime DOM selectors back to candidate source file:line positions.
 */
export async function buildWorkspaceSourceIndex(
  projectRoot: string,
): Promise<WorkspaceSourceIndex> {
  const resolvedRoot = path.resolve(projectRoot);
  const candidateRelPaths: string[] = [];

  async function walk(currentDir: string): Promise<void> {
    if (candidateRelPaths.length >= MAX_FILES * 2) return;
    let entries;
    try {
      entries = await fs.readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (candidateRelPaths.length >= MAX_FILES * 2) break;
      if (entry.isSymbolicLink()) continue;
      if (isSensitiveFilename(entry.name)) continue;

      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        await walk(fullPath);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!ALLOWED_EXTENSIONS.has(ext)) continue;
        const rel = path.relative(resolvedRoot, fullPath).split(path.sep).join('/');
        if (rel.startsWith('..') || path.isAbsolute(rel)) continue;
        candidateRelPaths.push(rel);
      }
    }
  }

  await walk(resolvedRoot);
  candidateRelPaths.sort((a, b) => {
    const wDiff = filePriorityWeight(a) - filePriorityWeight(b);
    return wDiff !== 0 ? wDiff : a.localeCompare(b);
  });

  const files: IndexedSourceFile[] = [];
  for (const rel of candidateRelPaths.slice(0, MAX_FILES)) {
    try {
      const safePath = assertPathInsideRoot(rel, resolvedRoot);
      const stat = await fs.stat(safePath);
      if (!stat.isFile() || stat.size > MAX_FILE_BYTES) continue;
      const raw = await fs.readFile(safePath, 'utf8');
      if (raw.includes('\u0000')) continue;
      files.push({
        relativePath: rel,
        lines: raw.split(/\r?\n/),
        lowerText: raw.toLowerCase(),
      });
    } catch {
      // Skip unreadable or outside-root files quietly
    }
  }

  return { projectRoot: resolvedRoot, files };
}

interface SearchNeedle {
  needle: string;
  matchReason: string;
  exactLineCheck?: (lineText: string) => boolean;
}

function unescapeCssIdent(raw: string): string {
  return raw.replace(/\\(.)/g, '$1');
}

function extractSearchNeedles(input: {
  selector?: string;
  htmlSnippet?: string;
  textHints?: string[];
}): SearchNeedle[] {
  const needles: SearchNeedle[] = [];
  const seen = new Set<string>();
  const push = (needle: string, matchReason: string) => {
    const clean = needle.trim();
    if (clean.length < 2 || seen.has(`${matchReason}::${clean}`)) return;
    seen.add(`${matchReason}::${clean}`);
    needles.push({ needle: clean, matchReason });
  };

  const combined = `${input.selector ?? ''} ${input.htmlSnippet ?? ''}`;

  // 1. data-testid (highest confidence)
  for (const m of combined.matchAll(/data-testid\s*=\s*["']([^"']+)["']/gi)) {
    if (m[1]) push(m[1], 'data-testid match');
  }

  // 2. HTML / CSS id (#id or id="...")
  for (const m of combined.matchAll(/\bid\s*=\s*["']([^"']+)["']/gi)) {
    if (m[1]) push(m[1], 'id attribute match');
  }
  if (input.selector) {
    for (const m of input.selector.matchAll(/#([a-zA-Z0-9_\\:-]+)/g)) {
      if (m[1]) push(unescapeCssIdent(m[1]), 'id selector match');
    }
  }

  // 3. name="foo" attribute
  for (const m of combined.matchAll(/\bname\s*=\s*["']([^"']+)["']/gi)) {
    if (m[1]) push(m[1], 'name attribute match');
  }

  // 4. Explicit non-generic class names (.class or class="...")
  if (input.selector) {
    for (const m of input.selector.matchAll(/\.([a-zA-Z0-9_\\:-]+)/g)) {
      const cls = m[1] ? unescapeCssIdent(m[1]) : '';
      if (cls.length >= 3 && !GENERIC_CLASS_NAMES.has(cls.toLowerCase())) {
        push(cls, 'class selector match');
      }
    }
  }

  // 5. Distinct text hints (e.g. contradictory claims or button labels)
  for (const hint of input.textHints ?? []) {
    const trimmed = hint.trim();
    if (trimmed.length >= 4 && trimmed.length <= 64) {
      push(trimmed, 'copy/text match');
    }
  }

  // 6. Inner text from HTML snippet
  if (input.htmlSnippet) {
    const textOnly = input.htmlSnippet.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (textOnly.length >= 5 && textOnly.length <= 60) {
      push(textOnly, 'element text match');
    }
  }

  return needles;
}

export function mapFindingToSource(
  index: WorkspaceSourceIndex,
  input: {
    selector?: string;
    htmlSnippet?: string;
    textHints?: string[];
  },
): SourceLocation | undefined {
  if (index.files.length === 0) return undefined;
  const needles = extractSearchNeedles(input);
  if (needles.length === 0) return undefined;

  for (const item of needles) {
    const lowerNeedle = item.needle.toLowerCase();
    for (const file of index.files) {
      if (!file.lowerText.includes(lowerNeedle)) continue;

      for (let i = 0; i < file.lines.length; i += 1) {
        const lineText = file.lines[i] ?? '';
        const lowerLine = lineText.toLowerCase();
        if (!lowerLine.includes(lowerNeedle)) continue;

        // Avoid matching CSS style rules on attribute selectors if TSX/HTML exists later?
        // Actually preferring markup/component declarations when id="..." or data-testid="..." matches:
        if (item.matchReason.startsWith('id') || item.matchReason.startsWith('data-testid')) {
          const isMarkupAttr =
            lineText.includes(`id="${item.needle}"`) ||
            lineText.includes(`id='${item.needle}'`) ||
            lineText.includes(`id={"${item.needle}"}`) ||
            lineText.includes(`data-testid="${item.needle}"`) ||
            lineText.includes(`data-testid='${item.needle}'`);
          if (!isMarkupAttr && file.relativePath.endsWith('.css')) {
            continue;
          }
        }

        return {
          filePath: file.relativePath,
          line: i + 1,
          matchReason: `${item.matchReason}: "${item.needle}"`,
        };
      }
    }
  }

  // Second pass allowing CSS files if no TSX/HTML attribute declaration matched
  for (const item of needles) {
    const lowerNeedle = item.needle.toLowerCase();
    for (const file of index.files) {
      if (!file.lowerText.includes(lowerNeedle)) continue;
      for (let i = 0; i < file.lines.length; i += 1) {
        if ((file.lines[i] ?? '').toLowerCase().includes(lowerNeedle)) {
          return {
            filePath: file.relativePath,
            line: i + 1,
            matchReason: `${item.matchReason}: "${item.needle}"`,
          };
        }
      }
    }
  }

  return undefined;
}

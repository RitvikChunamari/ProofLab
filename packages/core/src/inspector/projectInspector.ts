import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  FrameworkKind,
  ProjectInspection,
} from '../types/audit.js';
import {
  assertPathInsideRoot,
  validateTargetUrl,
} from '../security/targetPolicy.js';
import { sanitizeUrlForReport } from '../security/redactor.js';

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  '.nuxt',
  '.svelte-kit',
  '.astro',
  '.prooflab',
  'dist',
  'build',
  'coverage',
  '.turbo',
  '.vercel',
]);

const SENSITIVE_FILE_PATTERN =
  /^\.env(?:\.|$)|\.(?:pem|key|p12|pfx|crt|secret)$/i;

interface PackageJsonShape {
  name?: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

async function readPackageJson(
  rootDir: string,
): Promise<PackageJsonShape | null> {
  try {
    const raw = await fs.readFile(path.join(rootDir, 'package.json'), 'utf8');
    return JSON.parse(raw) as PackageJsonShape;
  } catch {
    return null;
  }
}

async function detectPackageManager(
  rootDir: string,
  hasPackageJson: boolean,
): Promise<ProjectInspection['packageManager']> {
  if (!hasPackageJson) return 'none';
  const checks: Array<[string, ProjectInspection['packageManager']]> = [
    ['pnpm-lock.yaml', 'pnpm'],
    ['yarn.lock', 'yarn'],
    ['bun.lockb', 'bun'],
    ['bun.lock', 'bun'],
    ['package-lock.json', 'npm'],
  ];
  for (const [lockfile, manager] of checks) {
    try {
      await fs.access(path.join(rootDir, lockfile));
      return manager;
    } catch {
      // continue
    }
  }
  return 'npm';
}

function detectFramework(
  pkg: PackageJsonShape | null,
  scannedFiles: readonly string[],
): FrameworkKind {
  const deps = {
    ...(pkg?.dependencies ?? {}),
    ...(pkg?.devDependencies ?? {}),
  };

  if ('next' in deps) return 'nextjs';
  if ('astro' in deps) return 'astro';
  if ('@angular/core' in deps) return 'angular';
  if ('svelte' in deps || '@sveltejs/kit' in deps) return 'svelte';
  if ('vue' in deps || 'nuxt' in deps) return 'vue';
  if ('react' in deps || 'react-dom' in deps) return 'react';

  const hasHtml = scannedFiles.some((file) => /\.html?$/i.test(file));
  if (hasHtml) return 'static-html';
  return 'unknown';
}

function detectExistingTestTools(pkg: PackageJsonShape | null): string[] {
  const deps = {
    ...(pkg?.dependencies ?? {}),
    ...(pkg?.devDependencies ?? {}),
  };
  const found: string[] = [];
  const candidates: Array<[string, string]> = [
    ['@playwright/test', 'Playwright'],
    ['playwright', 'Playwright'],
    ['@axe-core/playwright', 'axe-core'],
    ['axe-core', 'axe-core'],
    ['vitest', 'Vitest'],
    ['jest', 'Jest'],
    ['cypress', 'Cypress'],
    ['@testing-library/react', 'Testing Library'],
    ['lighthouse', 'Lighthouse'],
  ];
  for (const [dep, label] of candidates) {
    if (dep in deps && !found.includes(label)) {
      found.push(label);
    }
  }
  return found;
}

function extractDevCommands(
  pkg: PackageJsonShape | null,
  pm: ProjectInspection['packageManager'],
): string[] {
  if (!pkg?.scripts) return [];
  const runner = pm === 'none' || pm === 'npm' ? 'npm run' : pm;
  const preferred = ['dev', 'start', 'preview', 'serve'];
  const commands: string[] = [];
  for (const key of preferred) {
    if (pkg.scripts[key]) {
      commands.push(`${runner} ${key}`);
    }
  }
  return commands;
}

async function scanWorkspaceFiles(
  rootDir: string,
  maxFiles = 500,
): Promise<string[]> {
  const results: string[] = [];
  async function walk(current: string, depth: number): Promise<void> {
    if (depth > 5 || results.length >= maxFiles) return;
    let entries;
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (results.length >= maxFiles) break;
      if (IGNORED_DIRS.has(entry.name)) continue;
      if (SENSITIVE_FILE_PATTERN.test(entry.name)) continue;

      const full = path.join(current, entry.name);
      const rel = path.relative(rootDir, full).replace(/\\/g, '/');
      if (entry.isDirectory()) {
        await walk(full, depth + 1);
      } else if (entry.isFile()) {
        results.push(rel);
      }
    }
  }
  await walk(rootDir, 0);
  return results;
}

function discoverRoutesFromFiles(
  framework: FrameworkKind,
  files: readonly string[],
): string[] {
  const routes = new Set<string>(['/']);

  for (const file of files) {
    // Next.js App Router: app/<route>/page.tsx or src/app/<route>/page.tsx
    const nextApp = file.match(/^(?:src\/)?app\/(.+)\/page\.(?:tsx|ts|jsx|js)$/);
    if (nextApp) {
      const seg = nextApp[1]
        .split('/')
        .filter((s) => !s.startsWith('(') && !s.startsWith('['))
        .join('/');
      if (seg) routes.add(`/${seg}`);
      continue;
    }

    // Next/Vue/Astro pages: pages/<route>.(tsx|vue|astro|html)
    const pagesMatch = file.match(
      /^(?:src\/)?pages\/(.+)\.(?:tsx|ts|jsx|js|vue|astro|html)$/,
    );
    if (pagesMatch) {
      const seg = pagesMatch[1];
      if (!seg.startsWith('_') && !seg.startsWith('api/') && !seg.includes('[')) {
        const cleaned = seg.replace(/\/index$/, '').replace(/^index$/, '');
        routes.add(cleaned ? `/${cleaned}` : '/');
      }
      continue;
    }

    // SvelteKit: src/routes/<route>/+page.svelte
    const svelteMatch = file.match(/^src\/routes\/(.+)\/\+page\.svelte$/);
    if (svelteMatch && !svelteMatch[1].includes('[')) {
      routes.add(`/${svelteMatch[1]}`);
      continue;
    }

    // Static HTML pages at top level or public/
    if (framework === 'static-html' || files.length < 30) {
      const htmlMatch = file.match(/^([^/]+)\.html$/i);
      if (htmlMatch && htmlMatch[1].toLowerCase() !== 'index') {
        routes.add(`/${htmlMatch[1]}.html`);
      }
    }
  }

  return Array.from(routes).slice(0, 12);
}

export async function probeHttpServer(
  rawUrl: string,
  timeoutMs = 4_000,
): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(rawUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
    });
    return res.status >= 100 && res.status < 600;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export interface InspectProjectInput {
  projectRoot: string;
  targetUrl?: string;
  staticDir?: string;
  allowedOrigins?: string[];
  probeServer?: boolean;
}

export async function inspectProject(
  input: InspectProjectInput,
): Promise<ProjectInspection> {
  const resolvedRoot = path.resolve(input.projectRoot);
  const [pkg, files] = await Promise.all([
    readPackageJson(resolvedRoot),
    scanWorkspaceFiles(resolvedRoot),
  ]);

  const packageManager = await detectPackageManager(resolvedRoot, pkg !== null);
  const framework = detectFramework(pkg, files);
  const devCommands = extractDevCommands(pkg, packageManager);
  const existingTestTools = detectExistingTestTools(pkg);
  const discoveredRoutes = discoverRoutesFromFiles(framework, files);
  const staticEntryFound = files.some((f) =>
    /(?:^|\/)index\.html?$/i.test(f),
  );

  let serverStatus: ProjectInspection['serverStatus'] = 'not_checked';
  let checkedUrl: string | undefined;

  if (input.targetUrl) {
    validateTargetUrl(input.targetUrl, input.allowedOrigins ?? []);
    checkedUrl = sanitizeUrlForReport(input.targetUrl);
    if (input.probeServer !== false) {
      const ok = await probeHttpServer(input.targetUrl);
      serverStatus = ok ? 'reachable' : 'unreachable';
    }
  } else if (input.staticDir) {
    const resolvedStatic = assertPathInsideRoot(input.staticDir, resolvedRoot);
    try {
      await fs.access(resolvedStatic);
      serverStatus = 'static_dir_ready';
    } catch {
      serverStatus = 'unreachable';
    }
  } else if (framework === 'static-html' && staticEntryFound) {
    serverStatus = 'static_dir_ready';
  }

  const projectName = pkg?.name || path.basename(resolvedRoot) || 'project';
  const suggestedUserGoals: string[] = [
    `Complete the primary user task on ${discoveredRoutes[0] ?? '/'} using both pointer and keyboard navigation`,
    'Verify layout clarity, zero horizontal overflow, and readable typography across desktop (1440px), tablet (768px), and mobile (375px, 320px)',
    'Verify accessible button/input labels, visible keyboard focus, and reduced-motion behavior',
  ];

  return {
    projectRoot: resolvedRoot,
    projectName,
    framework,
    packageManager,
    devCommands,
    existingTestTools,
    discoveredRoutes,
    staticEntryFound,
    serverStatus,
    ...(checkedUrl ? { checkedUrl } : {}),
    suggestedUserGoals,
    redactionNotice:
      'Read-only inspection skipped .env*, key/certificate files, node_modules, and .git. No project source files were modified.',
  };
}

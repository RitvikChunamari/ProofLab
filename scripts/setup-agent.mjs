#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const cliBin = path.join(repoRoot, 'packages', 'cli', 'dist', 'bin.js');

const userArgs = process.argv.slice(2);

if (userArgs.includes('--help') || userArgs.includes('-h')) {
  process.stdout.write(
    [
      'ProofLab 2.0 Cross-Agent Setup Wrapper',
      '',
      'Usage:',
      '  node scripts/setup-agent.mjs [codex|claude|antigravity|opencode|cursor|vscode|windsurf|gemini|cline|all] [options]',
      '',
      'Guardrails:',
      '  - Defaults to dry-run (prints exact merged config + macOS & Windows paths; writes nothing).',
      '  - Pass `--local-bin` to point directly at this checkout\'s built packages/mcp/dist/bin.js.',
      '  - Pass `--remote-url http://127.0.0.1:4179/mcp` to configure Streamable HTTP mode.',
      '  - Pass `--write --scope project` (optionally with `--install-skill` and/or `--install-rules`) to merge inside the workspace.',
      '  - `--scope user --write` is REFUSED unless `--confirm-user-scope` is explicitly passed.',
      '',
      'Examples:',
      '  node scripts/setup-agent.mjs all --scope project --os macos --local-bin',
      '  node scripts/setup-agent.mjs all --scope project --os windows',
      '  node scripts/setup-agent.mjs cursor --scope project --local-bin --install-skill --install-rules --write --project /path/to/app',
      '  node scripts/setup-agent.mjs vscode --scope project --local-bin --install-skill --install-rules --write --project /path/to/app',
      '',
    ].join('\n'),
  );
  process.exit(0);
}

if (!fs.existsSync(cliBin)) {
  process.stderr.write(
    [
      'Error: ProofLab CLI build not found at packages/cli/dist/bin.js.',
      'Build the v2 packages first with: npm run build:v2',
      '',
    ].join('\n'),
  );
  process.exit(1);
}

// Explicit consent guardrail before invoking CLI
const wantsWrite = userArgs.includes('--write') && !userArgs.includes('--dry-run');
const scopeIdx = userArgs.indexOf('--scope');
const scopeValue =
  scopeIdx >= 0
    ? userArgs[scopeIdx + 1]
    : userArgs.find((a) => a.startsWith('--scope='))?.split('=')[1];
const isUserScope = scopeValue === 'user';
const confirmedUserScope = userArgs.includes('--confirm-user-scope');

if (wantsWrite && isUserScope && !confirmedUserScope) {
  const payload = {
    error: {
      code: 'TARGET_BLOCKED_BY_POLICY',
      message:
        'Refusing to modify user-level agent configuration without explicit `--confirm-user-scope`.',
      hint: 'Preview first without `--write`, use `--scope project --write`, or add `--confirm-user-scope` after reviewing the dry-run output.',
    },
  };
  if (userArgs.includes('--json')) {
    process.stderr.write(`${JSON.stringify(payload, null, 2)}\n`);
  } else {
    process.stderr.write(
      `Error [${payload.error.code}]: ${payload.error.message}\nHint: ${payload.error.hint}\n`,
    );
  }
  process.exit(1);
}

const forwarded = userArgs.length > 0 ? userArgs : ['all', '--dry-run'];
const child = spawnSync(process.execPath, [cliBin, 'init-agent', ...forwarded], {
  stdio: 'inherit',
  env: process.env,
});

if (child.error) {
  process.stderr.write(`Failed to execute ProofLab CLI: ${child.error.message}\n`);
  process.exit(1);
}

process.exit(child.status ?? 0);

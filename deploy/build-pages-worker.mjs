import { readFileSync } from 'node:fs';

const sha = process.argv[2];
if (!/^[a-f0-9]{40}$/.test(sha ?? '')) {
  console.error('Pass the exact 40-character pages-dist commit SHA.');
  process.exit(1);
}
const template = readFileSync(new URL('./pages-worker.template.mjs', import.meta.url), 'utf8');
const marker = '__PROOFLAB_PAGES_SHA__';
if (template.split(marker).length !== 2) throw new Error('Expected exactly one bundle SHA placeholder.');
process.stdout.write(template.replace(marker, sha));

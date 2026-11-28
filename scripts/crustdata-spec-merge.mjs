// Rebuilds public/specs/crustdata-2025-11-01.json.
//
// Crustdata publishes its OpenAPI YAML files only behind a login, but every reference page of
// docs.crustdata.com embeds the YAML of its endpoint. This script downloads the pages listed in
// scripts/crustdata-spec-pages.txt, extracts those blocks and merges them into one spec.
//
// Usage:  npm run spec:crustdata            (downloads the pages)
//         node scripts/crustdata-spec-merge.mjs --from-dir <folder with the saved .md pages>
//
// Only synchronous endpoints are listed. To add one, append its docs URL (ending in .md) to the pages file.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pagesFile = join(root, 'scripts', 'crustdata-spec-pages.txt');
const outFile = join(root, 'public', 'specs', 'crustdata-2025-11-01.json');

const fromDirAt = process.argv.indexOf('--from-dir');
const fromDir = fromDirAt >= 0 ? process.argv[fromDirAt + 1] : null;

async function loadPages() {
  if (fromDir) {
    if (!existsSync(fromDir)) throw new Error(`Folder not found: ${fromDir}`);
    return readdirSync(fromDir).map((name) => ({ name, text: readFileSync(join(fromDir, name), 'utf8') }));
  }
  const urls = readFileSync(pagesFile, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const pages = [];
  for (const url of urls) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} answered ${res.status}`);
    pages.push({ name: url.split('/').pop(), text: await res.text() });
  }
  return pages;
}

const out = {
  openapi: '3.0.3',
  info: {
    title: 'Crustdata API (subset for Integra Scraping Test)',
    version: '2025-11-01',
    description: 'Merged from the OpenAPI blocks embedded in https://docs.crustdata.com/api-reference/*.md pages.',
  },
  servers: [{ url: 'https://api.crustdata.com' }],
  paths: {},
  components: { schemas: {}, securitySchemes: {}, parameters: {}, responses: {}, examples: {}, headers: {} },
};

const report = [];
for (const { name, text } of await loadPages()) {
  const blocks = [...text.matchAll(/```ya?ml[^\n]*\n([\s\S]*?)```/g)].map((m) => m[1]);
  let used = 0;
  for (const block of blocks) {
    let doc;
    try {
      doc = yaml.load(block);
    } catch (e) {
      report.push(`${name}: YAML error ${e.message.split('\n')[0]}`);
      continue;
    }
    if (!doc || typeof doc !== 'object' || !doc.paths) continue;
    used++;
    for (const [p, ops] of Object.entries(doc.paths)) out.paths[p] = { ...(out.paths[p] ?? {}), ...ops };
    for (const [section, entries] of Object.entries(doc.components ?? {})) {
      out.components[section] = { ...(out.components[section] ?? {}), ...entries };
    }
  }
  report.push(`${name}: ${blocks.length} yaml blocks, ${used} with paths`);
}

writeFileSync(outFile, JSON.stringify(out));
console.log(report.join('\n'));
console.log(`Wrote ${outFile} with ${Object.keys(out.paths).length} paths.`);

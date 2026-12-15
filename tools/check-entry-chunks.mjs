// Checks a production build: the chunks every route or phone page loads must not
// reach the Babylon core (vendor-babylon) or JSZip/pako through static imports.
// Usage: node tools/check-entry-chunks.mjs [distDir]   (default: dist)
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const dist = path.resolve(process.argv[2] ?? 'dist');
const assets = path.join(dist, 'assets');
if (!existsSync(assets)) {
  console.error(`check-entry-chunks: ${assets} not found. Build first (npm run build).`);
  process.exit(2);
}

const files = readdirSync(assets).filter(name => name.endsWith('.js'));
const source = new Map(files.map(name => [name, readFileSync(path.join(assets, name), 'utf8')]));

/** Static imports only (import ... from "./x.js" and import "./x.js"); import() is lazy and allowed. */
function staticImports(code) {
  const found = new Set();
  const pattern = /(?:^|[;\s}])(?:import|export)\s*(?:[\w*${}\s,]+?\s*from\s*)?["']\.\/([^"']+\.js)["']/g;
  for (const match of code.matchAll(pattern)) found.add(match[1]);
  return [...found];
}

function reach(start) {
  const seen = new Set();
  const via = new Map();
  const stack = [start];
  while (stack.length) {
    const name = stack.pop();
    if (seen.has(name)) continue;
    seen.add(name);
    for (const dep of staticImports(source.get(name) ?? '')) {
      if (!via.has(dep)) via.set(dep, name);
      stack.push(dep);
    }
  }
  return { seen, via };
}

function chain(via, start, end) {
  const steps = [end];
  while (steps[0] !== start && via.has(steps[0])) steps.unshift(via.get(steps[0]));
  return steps.join(' -> ');
}

// The entry chunk and the chunks phone pages and the shell load.
const watched = ['index-', 'App-', 'MobileHome-', 'ShoppingPage-', 'CalendarView-'];
const failures = [];
let checked = 0;
for (const prefix of watched) {
  const matches = files.filter(name => name.startsWith(prefix));
  if (!matches.length) { failures.push(`no ${prefix}*.js chunk found`); continue; }
  for (const name of matches) {
    checked++;
    const { seen, via } = reach(name);
    for (const dep of seen) {
      if (dep.startsWith('vendor-babylon')) failures.push(`${name} reaches ${dep}: ${chain(via, name, dep)}`);
    }
  }
}
// JSZip (with pako) is loaded on demand for backups only.
for (const name of files.filter(name => name.startsWith('index-'))) {
  if (/pako|JSZip/.test(source.get(name))) failures.push(`${name} contains JSZip or pako`);
}

if (failures.length) {
  console.error(`check-entry-chunks: ${failures.length} problem(s) in ${dist}`);
  for (const failure of failures) console.error(`  ${failure}`);
  process.exit(1);
}
console.log(`check-entry-chunks: ${checked} chunk(s) in ${dist} stay free of vendor-babylon; entry has no JSZip.`);

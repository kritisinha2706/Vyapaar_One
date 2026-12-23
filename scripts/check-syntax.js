import { readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const roots = ['packages', 'apps', 'scripts'];
const files = [];

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry.startsWith('.')) continue;
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) walk(full);
    else if (full.endsWith('.js')) files.push(full);
  }
}

for (const root of roots) {
  try {
    walk(root);
  } catch {
    // skip absent root
  }
}

let failed = 0;
for (const file of files) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (err) {
    failed += 1;
    console.error(`SYNTAX ERROR: ${file}\n${err.stderr?.toString() || err.message}`);
  }
}

if (failed > 0) process.exit(1);
console.log(`Syntax check passed for ${files.length} JS files.`);

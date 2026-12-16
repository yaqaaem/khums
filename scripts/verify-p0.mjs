#!/usr/bin/env node
/**
 * Single cross-platform (Windows & Linux) local/CI verification runner for KhumsYar P0.
 *
 * Uses only Node.js built-in modules and invokes local TypeScript and Vitest
 * entrypoints directly via process.execPath (no shell-specific syntax, no extra
 * dependencies). Fails immediately on the first non-zero exit or error.
 *
 * Note: Node.js is used ONLY in this developer verification tool; src/core/
 * remains pure ES2022 and is checked independently via tsconfig.core.json.
 */

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..');

const tscBin = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');
const vitestBin = path.join(repoRoot, 'node_modules', 'vitest', 'vitest.mjs');

for (const [label, filePath] of [
  ['TypeScript CLI', tscBin],
  ['Vitest CLI', vitestBin],
]) {
  if (!existsSync(filePath)) {
    console.error(
      `[verify:p0] Missing ${label} at ${path.relative(repoRoot, filePath)}. Run "npm ci --ignore-scripts" first.`
    );
    process.exit(1);
  }
}

const steps = [
  {
    name: 'Typecheck full project (tsc --noEmit)',
    bin: tscBin,
    args: ['--noEmit'],
  },
  {
    name: 'Verify core isolation without Node/DOM types (tsc -p tsconfig.core.json --noEmit)',
    bin: tscBin,
    args: ['-p', 'tsconfig.core.json', '--noEmit'],
  },
  {
    name: 'Build TypeScript output (tsc)',
    bin: tscBin,
    args: [],
  },
  {
    name: 'Run P0 test suite (TZ=UTC)',
    bin: vitestBin,
    args: ['run'],
    tz: 'UTC',
  },
  {
    name: 'Run P0 test suite (TZ=Asia/Tehran)',
    bin: vitestBin,
    args: ['run'],
    tz: 'Asia/Tehran',
  },
  {
    name: 'Run P0 test suite (TZ=America/Los_Angeles)',
    bin: vitestBin,
    args: ['run'],
    tz: 'America/Los_Angeles',
  },
];

for (let i = 0; i < steps.length; i++) {
  const step = steps[i];
  console.log(`\n[verify:p0] (${i + 1}/${steps.length}) ${step.name}`);

  const env = step.tz ? { ...process.env, TZ: step.tz } : { ...process.env };
  const result = spawnSync(process.execPath, [step.bin, ...step.args], {
    cwd: repoRoot,
    stdio: 'inherit',
    env,
  });

  if (result.error) {
    console.error(`[verify:p0] FAILED (${step.name}): ${result.error.message}`);
    process.exit(1);
  }
  if (result.signal) {
    console.error(`[verify:p0] TERMINATED BY SIGNAL (${step.name}): ${result.signal}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    console.error(`[verify:p0] FAILED (${step.name}) with exit code ${result.status}`);
    process.exit(result.status ?? 1);
  }
}

console.log('\n[verify:p0] All 6 verification steps passed.');

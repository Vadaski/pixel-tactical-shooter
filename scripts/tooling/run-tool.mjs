#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const [tool, ...toolArgs] = process.argv.slice(2);

const TOOL_PACKAGE_ENTRIES = {
  tsc: 'typescript/bin/tsc',
  vite: 'vite/bin/vite.js',
  vitest: 'vitest/vitest.mjs'
};

if (!tool) {
  console.error('[run-tool] usage: node scripts/tooling/run-tool.mjs <tool> [...args]');
  process.exit(1);
}

const result = runTool(tool, toolArgs);

if (typeof result.status === 'number') {
  process.exit(result.status);
}

if (result.error instanceof Error) {
  console.error(`[run-tool] ${result.error.message}`);
}

process.exit(1);

function runTool(toolName, args) {
  const cwd = process.cwd();
  const localBin = path.join(cwd, 'node_modules', '.bin', process.platform === 'win32' ? `${toolName}.cmd` : toolName);

  if (existsSync(localBin)) {
    return spawnSync(localBin, args, {
      stdio: 'inherit',
      cwd,
      env: process.env,
      shell: process.platform === 'win32'
    });
  }

  const packageEntry = TOOL_PACKAGE_ENTRIES[toolName];
  if (packageEntry) {
    try {
      const requireFromCwd = createRequire(path.join(cwd, 'package.json'));
      const resolvedEntry = requireFromCwd.resolve(packageEntry);

      return spawnSync(process.execPath, [resolvedEntry, ...args], {
        stdio: 'inherit',
        cwd,
        env: process.env
      });
    } catch {
      // fall through to PATH resolution
    }
  }

  return spawnSync(toolName, args, {
    stdio: 'inherit',
    cwd,
    env: process.env,
    shell: process.platform === 'win32'
  });
}

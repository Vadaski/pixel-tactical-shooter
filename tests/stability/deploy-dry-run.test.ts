import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const scriptPath = path.resolve(process.cwd(), 'scripts/deploy-dry-run.mjs');
const tempDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirectories.map((directory) => rm(directory, { recursive: true, force: true })));
  tempDirectories.length = 0;
});

describe('deploy:dry-run manifest generation', () => {
  it(
    'does not include its own manifest in the hash inputs',
    async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'csgo-deploy-dry-run-'));
    tempDirectories.push(root);

    const dist = path.join(root, 'dist');
    await mkdir(path.join(dist, 'assets'), { recursive: true });
    await writeFile(path.join(dist, 'index.html'), '<!doctype html><html></html>\n');
    await writeFile(path.join(dist, 'assets', 'index.js'), 'console.log("hello");\n');
    await writeFile(path.join(dist, 'deploy-dry-run.json'), '{"stale":true}\n');

    const firstRun = spawnSync(process.execPath, [scriptPath], { cwd: root, encoding: 'utf8' });
    expect(firstRun.status).toBe(0);

    const secondRun = spawnSync(process.execPath, [scriptPath], { cwd: root, encoding: 'utf8' });
    expect(secondRun.status).toBe(0);

    const manifest = JSON.parse(
      await readFile(path.join(dist, 'deploy-dry-run.json'), 'utf8')
    ) as {
      files: Array<{ path: string; sha256: string }>;
    };

    expect(manifest.files.some((file) => file.path === 'deploy-dry-run.json')).toBe(false);

    for (const file of manifest.files) {
      const absolutePath = path.join(dist, file.path);
      const bytes = await readFile(absolutePath);
      const hash = createHash('sha256').update(bytes).digest('hex');
      expect(hash).toBe(file.sha256);
    }
    },
    20_000
  );
});

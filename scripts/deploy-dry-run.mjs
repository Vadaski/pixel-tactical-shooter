#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const distDir = path.join(root, 'dist');

async function main() {
  const stat = await safeStat(distDir);
  if (!stat || !stat.isDirectory()) {
    throw new Error('dist/ not found. Run `pnpm build` before deploy:dry-run.');
  }

  const manifestRelativePath = 'deploy-dry-run.json';
  const outPath = path.join(distDir, manifestRelativePath);

  const files = (await walkFiles(distDir)).filter((filePath) => path.resolve(filePath) !== path.resolve(outPath));
  if (files.length === 0) {
    throw new Error('dist/ is empty. Build artifacts are required for deploy dry-run.');
  }

  const manifestFiles = [];

  for (const filePath of files) {
    const bytes = await fs.readFile(filePath);
    const relativePath = path.relative(distDir, filePath).split(path.sep).join('/');
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    manifestFiles.push({
      path: relativePath,
      sizeBytes: bytes.byteLength,
      sha256
    });
  }

  manifestFiles.sort((a, b) => a.path.localeCompare(b.path));

  const manifest = {
    generatedAt: new Date().toISOString(),
    mode: 'dry-run',
    artifactRoot: 'dist',
    fileCount: manifestFiles.length,
    files: manifestFiles
  };

  await fs.writeFile(outPath, JSON.stringify(manifest, null, 2));

  console.log(`Deploy dry-run complete. Files checked: ${manifestFiles.length}`);
  console.log(`Manifest: ${path.relative(root, outPath)}`);
}

main().catch((error) => {
  console.error(`[deploy:dry-run] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});

async function walkFiles(directory) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walkFiles(fullPath)));
      continue;
    }

    if (entry.isFile()) {
      files.push(fullPath);
    }
  }

  return files;
}

async function safeStat(filePath) {
  try {
    return await fs.stat(filePath);
  } catch {
    return null;
  }
}

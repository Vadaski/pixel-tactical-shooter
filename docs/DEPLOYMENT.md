# Deployment Dry Run

## Purpose

`deploy:dry-run` validates build artifacts and generates an auditable manifest of files/hashes without uploading anything.

## Steps

1. Build assets:
   ```bash
   pnpm build
   ```
2. Run dry-run:
   ```bash
   pnpm deploy:dry-run
   ```
3. Inspect generated file:
   - `dist/deploy-dry-run.json`

## What gets validated

- `dist/` exists
- `dist/` is non-empty
- every built file hash (`sha256`) and size is recorded

## Promotion Guidance

Use this dry-run output as an input artifact in CI/CD before any real deployment action.

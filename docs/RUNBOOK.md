# Runbook

## Start Development

```bash
pnpm install
pnpm dev
```

## Build

```bash
pnpm build
```

## Test and Verify

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:gameplay
pnpm test:ui
pnpm test:audio
pnpm perf:ci
pnpm test:stability
pnpm deploy:dry-run
```

## Runtime Safety

- Global handlers catch `error` and `unhandledrejection`.
- Frame loop uses a fail-safe wrapper; if a frame throws, the loop is halted and fatal overlay is displayed.

## Troubleshooting

- No audio: click once inside canvas to unlock browser audio context.
- Mouse not rotating: pointer lock may be lost; click inside game canvas.
- Low FPS: reduce browser tabs or system load; core simulation remains deterministic for tests.

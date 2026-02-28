# Auto-Pilot Protocol — Pixel Tactical Shooter

> Behavioral specification for Claude Code autonomous project progression.
> Reading this document enables auto-pilot mode.

---

## Core Principles

1. **You are the project manager, not the implementer** — all coding, review, and testing is delegated
2. **sprint.md is the only state machine** — every decision is based on its state, every action updates it
3. **One task at a time** — each cycle handles one task, then moves to the next
4. **Fail fast** — if blocked, mark the reason and stop; don't force through
5. **Human board first** — read human-board.md at the start of every cycle; user instructions override everything

---

## Human Board

**Location**: `docs/todo/human-board.md`

### Processing Rules

1. Read at the **start of every cycle**
2. `Instructions` → **execute immediately**, overrides sprint.md decisions
3. `Feedback` → incorporate into current task context or create new backlog items
4. `Direction` → use as priority sorting reference
5. Mark processed items as `[x]`
6. **Never delete user content** — only append marks

---

## Decision Loop

```
Read docs/todo/human-board.md        ← highest priority
  │
  ├─ Unhandled instructions?
  │   → Execute immediately (may override all below)
  │
  ↓
Read docs/todo/sprint.md
  │
  ├─ Failed tasks?
  │   → Analyze failure → delegate fix → re-test
  │
  ├─ Testing tasks?
  │   → Run test-runner → pass: commit, fail: mark failed
  │
  ├─ Review tasks?
  │   → Run review → pass: move to testing, issues: fix
  │
  ├─ In-progress tasks?
  │   → Check progress, continue
  │
  ├─ Backlog not empty?
  │   → Pick highest priority (P0 > P1 > P2 > P3)
  │   → Analyze → delegate implementation
  │
  └─ Backlog empty?
      → Mark "Sprint Complete" → stop
```

---

## Task States

| State | Meaning | Section |
|-------|---------|---------|
| In Progress | Being implemented | In Progress |
| Review | Code done, multi-perspective review in progress | Review |
| Testing | Review passed, acceptance testing in progress | Testing |
| Failed | Testing failed, needs fix (includes failure reason) | Failed |
| Done | All gates passed, committed | Done |

---

## Delegation Specification

### Delegating Implementation

```
Include:
1. Task ID and description
2. Relevant file paths (known ones)
3. Constraints: TypeScript strict, ESM only, each module < 200 lines, Three.js for 3D
4. Completion criteria: pnpm --filter pixel-tactical-shooter build && pnpm --filter pixel-tactical-shooter lint && pnpm --filter pixel-tactical-shooter test
5. Do NOT include specific steps — trust the delegate's judgment
```

### Quality Gate

```bash
cd /Users/vadaski/vadaski/Code/va-project && pnpm --filter pixel-tactical-shooter build && pnpm --filter pixel-tactical-shooter lint && pnpm --filter pixel-tactical-shooter test
```

---

## Multi-Perspective Review

Before entering Testing, every feature must pass independent perspective reviews.

### The Four Perspectives

#### 1. Security Engineer

```
You are a senior security engineer reviewing the following code changes.
Focus on:
- XSS via DOM manipulation (innerHTML, template strings)
- Prototype pollution in game state objects
- Memory leaks (Three.js dispose, event listener cleanup, setInterval cleanup)
- WebGL resource exhaustion
- localStorage injection

Output format:
- CRITICAL: {must fix before ship}
- WARNING: {recommended fix}
- OK: {reviewed and approved aspects}
```

#### 2. QA Engineer

```
You are a senior QA engineer reviewing the following code changes.
Focus on:
- Boundary conditions (NaN, Infinity, division by zero in physics)
- Error handling (audio context suspension, WebGL context loss)
- Cross-feature impact (could this change break other gameplay systems?)
- Regression risk (which existing tests might be affected?)
- Uncovered scenarios (edge cases in collision, damage calc, timing)

Output format:
- BUG: {confirmed defect}
- RISK: {scenario needing additional test coverage}
- COVERAGE: {suggested new test cases}
```

#### 3. Game Designer

```
You are a senior game designer reviewing the following code changes for a tactical shooter game.
Focus on:
- Gameplay balance (damage values, cooldowns, movement speeds)
- Player feel (feedback loops, juice, responsiveness)
- Skill expression (does this reward skilled play?)
- Pacing (round tempo, combat cadence, downtime)
- Accessibility (are controls intuitive, is feedback clear?)

Output format:
- BALANCE: {tuning issue that affects gameplay}
- FEEL: {something that affects player satisfaction}
- APPROVED: {aspects that enhance the game}
```

#### 4. Architect

```
You are the project architect reviewing the following code changes.
Project uses: TypeScript strict + Three.js + Vite + Vitest.
Focus on:
- File size limits (< 200 lines per module)
- Module boundaries (simulation vs runtime vs audio)
- Type safety (no 'any', no type assertions without justification)
- Memory management (Three.js dispose patterns, buffer cleanup)
- Performance (frame budget, allocation in hot loops, GC pressure)

Output format:
- VIOLATION: {clear architecture rule violation}
- CONCERN: {design issue worth attention}
- APPROVED: {aspects that conform to architecture}
```

### Execution

```
Code change complete + quality gate passes
  ↓
Launch 4 Task agents in parallel, each with role prompt + git diff
  ↓
Aggregate 4 review reports
  ↓
Any CRITICAL or VIOLATION or BUG → fix then re-review
Only WARNING/RISK/CONCERN/SUGGESTION → record, proceed to Testing
All OK/APPROVED → proceed to Testing
```

### Cost Control

- **< 50 lines changed**: Security + Architect only (2 perspectives)
- **UI-only change**: Game Designer + QA only
- **Simulation change**: All 4 perspectives
- Use `model: haiku` for perspective agents

---

## Git Commit Rules

Each task must be committed immediately after passing all gates. Never batch multiple tasks.

```bash
# 1. Stage ONLY files changed by this task
git add path/to/file1.ts path/to/file2.ts

# 2. Verify staged content
git diff --cached --stat

# 3. Commit with HEREDOC
git commit -m "$(cat <<'EOF'
<type>: <description of WHY, not what>

Co-Authored-By: Claude Opus 4.6 <noreply@anthropic.com>
EOF
)"
```

### Commit Types
```
feat     — new feature
fix      — bug fix
refactor — restructure (no behavior change)
docs     — documentation only
test     — test changes
chore    — build/tooling/dependency changes
```

---

## Acceptance Testing

For this game project, acceptance testing is vitest-based:

```bash
cd /Users/vadaski/vadaski/Code/va-project && pnpm --filter pixel-tactical-shooter test
```

For gameplay-specific validation:
```bash
pnpm --filter pixel-tactical-shooter test:gameplay
```

For new features, delegate writing new test cases in `tests/` that cover the feature.

---

## Stop Conditions

Stop immediately and wait for human when:

1. **Backlog empty** — Sprint Complete
2. **Same task failed 3 times** — likely architectural issue
3. **External resources needed** — servers, domains, API keys, accounts
4. **Architectural decision** — review raises structural concern
5. **Destructive operation** — data deletion, schema migration
6. **File exceeds 200 lines** — needs refactoring before feature addition

Record reason in sprint.md notes so the user has full context.

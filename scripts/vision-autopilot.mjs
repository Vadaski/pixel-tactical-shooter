#!/usr/bin/env node

import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const visionArg = process.argv.slice(2).join(' ').trim();
const vision =
  visionArg ||
  'Build a premium tactical arena shooter with top-tier art direction, deep combat mastery loops, sticky progression, and launch-ready production quality.';

const importTargets = uniqueStrings([
  process.env.VA_ULTIMATE_AMPLIFIER_PATH,
  'va-ultimate-amplifier',
  resolve(process.cwd(), '..', 'va-ultimate-amplifier', 'dist', 'src', 'index.js'),
  resolve(process.cwd(), '..', '..', 'va-ultimate-amplifier', 'dist', 'src', 'index.js'),
  resolve(process.cwd(), '..', '..', 'Code', 'va-ultimate-amplifier', 'dist', 'src', 'index.js')
]);

const WishAmplifier = await resolveWishAmplifier(importTargets);

const llmBackend = {
  async generate(prompt) {
    return JSON.stringify(decomposePrompt(prompt), null, 2);
  }
};

const amplifier = new WishAmplifier({
  maxDepth: 2,
  maxNodes: 48,
  maxConcurrency: 4,
  decomposeOnly: true,
  llmBackend,
  cwd: process.cwd(),
  journalDir: resolve(process.cwd(), '.va', 'amplifications')
});

const result = await amplifier.amplify(vision);
const nodes = result.graph.topologicalSort();

const outputDir = resolve(process.cwd(), 'docs', 'autopilot');
mkdirSync(outputDir, { recursive: true });

const graphOutputPath = resolve(outputDir, 'VISION-GRAPH.json');
const roadmapOutputPath = resolve(outputDir, 'VISION-ROADMAP.md');

const graphSnapshot = {
  generatedAt: new Date().toISOString(),
  vision,
  summary: result.summary,
  nodes: nodes.map((node) => ({
    id: node.id,
    wish: node.wish,
    depth: node.depth,
    isLeaf: node.isLeaf,
    dependsOn: node.dependsOn ?? [],
    status: node.status
  }))
};

writeFileSync(graphOutputPath, `${JSON.stringify(graphSnapshot, null, 2)}\n`, 'utf-8');
writeFileSync(roadmapOutputPath, `${renderRoadmap(vision, nodes)}\n`, 'utf-8');

process.stdout.write(`Vision graph generated:\n- ${graphOutputPath}\n- ${roadmapOutputPath}\n`);

function decomposePrompt(prompt) {
  const wish = extractWish(prompt);
  const { depth, maxDepth } = extractDepth(prompt);
  const nearLeaf = depth + 1 >= maxDepth;
  const keyword = wish.toLowerCase();

  if (depth === 0) {
    return [
      {
        wish: 'Define a clear fantasy, target audience, and differentiator that can anchor premium positioning.',
        isLeaf: false,
        dependsOnIndex: null
      },
      {
        wish: 'Build a mastery-focused combat loop with measurable style expression and replay value.',
        isLeaf: false,
        dependsOnIndex: 0
      },
      {
        wish: 'Ship a top-tier visual and UX identity that feels intentional, polished, and instantly recognizable.',
        isLeaf: false,
        dependsOnIndex: 0
      },
      {
        wish: 'Create retention systems including progression, contracts, and daily reasons to return.',
        isLeaf: false,
        dependsOnIndex: 1
      },
      {
        wish: 'Design launch content, social hooks, and viral loops that support breakout growth.',
        isLeaf: false,
        dependsOnIndex: 2
      },
      {
        wish: 'Harden production quality with telemetry, testing, and release operations.',
        isLeaf: false,
        dependsOnIndex: 1
      }
    ];
  }

  if (keyword.includes('combat') || keyword.includes('mastery')) {
    return [
      leafItem(nearLeaf, 'Add momentum, style-rank, score chain, and contract pacing mechanics to every match.'),
      leafItem(nearLeaf, 'Expand weapon identity and readability with stronger feedback, recoil feel, and tactical roles.', 0),
      leafItem(nearLeaf, 'Design deterministic challenge presets for onboarding, mastery, and high-skill replay loops.', 1)
    ];
  }

  if (keyword.includes('visual') || keyword.includes('ux') || keyword.includes('identity')) {
    return [
      leafItem(nearLeaf, 'Define a coherent art direction with signature typography, palette, and environment language.'),
      leafItem(nearLeaf, 'Upgrade menu, HUD, and results UI to product-level hierarchy, spacing, and interaction polish.', 0),
      leafItem(nearLeaf, 'Improve in-game world fidelity with atmospheric lighting, set-dressing, and cohesive props.', 0)
    ];
  }

  if (keyword.includes('retention') || keyword.includes('progression') || keyword.includes('daily')) {
    return [
      leafItem(nearLeaf, 'Implement account-like progression tracks with unlock pacing and cosmetic reward ladders.'),
      leafItem(nearLeaf, 'Add rotating contracts, milestones, and seasonal objectives that refresh weekly.', 0),
      leafItem(nearLeaf, 'Introduce long-term mastery stats and personal best tracking for player self-challenge.', 1)
    ];
  }

  if (keyword.includes('launch') || keyword.includes('viral') || keyword.includes('growth')) {
    return [
      leafItem(nearLeaf, 'Design short-session highlight moments that are inherently clip-worthy and shareable.'),
      leafItem(nearLeaf, 'Create launch content beats including challenge events, creator kits, and community operations.', 0),
      leafItem(nearLeaf, 'Build referral and squad challenge mechanics that reward social propagation.', 1)
    ];
  }

  if (keyword.includes('production') || keyword.includes('testing') || keyword.includes('operations')) {
    return [
      leafItem(nearLeaf, 'Instrument telemetry for combat balance, funnel drop-off, and progression pacing.'),
      leafItem(nearLeaf, 'Strengthen CI gates with deterministic gameplay tests and performance budgets.', 0),
      leafItem(nearLeaf, 'Prepare shipping operations docs, QA runbooks, and release rollback plans.', 1)
    ];
  }

  if (keyword.includes('fantasy') || keyword.includes('differentiator') || keyword.includes('audience')) {
    return [
      leafItem(nearLeaf, 'Codify value proposition and tone of voice for premium storefront positioning.'),
      leafItem(nearLeaf, 'Define 3 player archetypes and map features to each cohort needs.', 0),
      leafItem(nearLeaf, 'Translate the product fantasy into concrete in-game pillars and KPI targets.', 1)
    ];
  }

  return [
    leafItem(nearLeaf, `Break down and execute: ${wish}`),
    leafItem(nearLeaf, `Validate quality and gameplay value for: ${wish}`, 0)
  ];
}

function leafItem(forceLeaf, wish, dependsOnIndex = null) {
  return {
    wish,
    isLeaf: forceLeaf,
    dependsOnIndex
  };
}

function extractWish(prompt) {
  const wishMatch = prompt.match(/## Wish to Decompose\s*([\s\S]+)$/);
  if (wishMatch?.[1]) {
    return wishMatch[1].trim();
  }
  const fallbackMatch = prompt.match(/Parent wish:\s*(.+)/);
  if (fallbackMatch?.[1]) {
    return fallbackMatch[1].trim();
  }
  return 'Unknown wish';
}

function extractDepth(prompt) {
  const depthMatch = prompt.match(/Current depth:\s*(\d+)\s*\/\s*max\s*(\d+)/);
  if (!depthMatch?.[1] || !depthMatch?.[2]) {
    return { depth: 0, maxDepth: 2 };
  }
  return {
    depth: Number(depthMatch[1]),
    maxDepth: Number(depthMatch[2])
  };
}

function renderRoadmap(visionText, nodes) {
  const lines = [
    '# Vision Roadmap',
    '',
    `## Vision`,
    '',
    visionText,
    '',
    '## Decomposed Wishes',
    ''
  ];

  for (const node of nodes) {
    const indent = '  '.repeat(node.depth);
    const deps = node.dependsOn && node.dependsOn.length > 0 ? ` deps: ${node.dependsOn.join(', ')}` : '';
    lines.push(`${indent}- [${node.id}] ${node.wish} (${node.isLeaf ? 'leaf' : 'branch'}${deps})`);
  }

  return lines.join('\n');
}

async function resolveWishAmplifier(targets) {
  for (const target of targets) {
    try {
      const mod = await import(target);
      if (typeof mod.WishAmplifier === 'function') {
        return mod.WishAmplifier;
      }
    } catch {
      // try next candidate
    }
  }

  process.stderr.write(
    `Unable to load va-ultimate-amplifier.\nTried:\n${targets.map((target) => `- ${target}`).join('\n')}\n` +
      'Set VA_ULTIMATE_AMPLIFIER_PATH to your local dist/src/index.js path if needed.\n'
  );
  process.exit(1);
}

function uniqueStrings(values) {
  return [...new Set(values.filter((value) => typeof value === 'string' && value.length > 0))];
}

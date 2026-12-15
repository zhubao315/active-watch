#!/usr/bin/env node
/**
 * Weekly Intelligence — ACTIVE agent workflow (R4).
 *
 * A deterministic orchestration over the read-only Agent API tools. This is
 * the ACTIVE instantiation of the workflow pattern formalised in uSkill v2.2
 * (`core/uskills/orchestrator.py`): an ordered plan of steps, each bound to
 * one tool call, with an approval gate before anything leaves this machine
 * and checkpoints so a run can be inspected after the fact.
 *
 * The declarative contract lives in `workflows/weekly-intelligence.plan.json`
 * (uSkill WorkflowPlan-compatible: workflow_id / steps[].step_id /
 * skill_id / inputs / requires_approval). `skill_id` here names an Agent API
 * tool; the executor bridge maps tool names to `tools/agent-api.mjs` calls.
 * The plan file is validated against the live tool registry by tests, so the
 * declarative contract can never drift from the executable surface.
 *
 * Honesty rules inherited from weekly-report.mjs and the ecosystem:
 * - every number is computed by tools/agent-api.mjs; nothing is invented
 * - a stale index or missing week is reported as gaps, never zero-filled
 * - the run writes ONLY under reports/ (never a site's data)
 *
 * Usage:
 *   node tools/weekly-intelligence.mjs [--week 2026-W50] [--out reports/…]
 *   node tools/weekly-intelligence.mjs --plan-only   # print the plan contract
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { callTool, TOOLS } from './agent-api.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PLAN_PATH = path.join(ROOT, 'workflows', 'weekly-intelligence.plan.json');

/** Load and structurally validate the declarative plan against the registry. */
export const loadPlan = () => {
  const plan = JSON.parse(readFileSync(PLAN_PATH, 'utf8'));
  const errors = [];
  if (!plan.workflow_id) errors.push('workflow_id missing');
  const seen = new Set();
  for (const step of plan.steps ?? []) {
    if (!step.step_id) errors.push('a step is missing step_id');
    if (seen.has(step.step_id)) errors.push(`duplicate step_id ${step.step_id}`);
    seen.add(step.step_id);
    if (!TOOLS[step.skill_id]) errors.push(`step ${step.step_id}: skill_id ${JSON.stringify(step.skill_id)} is not a registered Agent API tool`);
  }
  if (errors.length) throw new Error(`invalid workflow plan: ${errors.join('; ')}`);
  return plan;
};

/**
 * Execute the plan. Step executor is injectable (uSkill orchestrator style);
 * default executor calls the Agent API. Approval gate: publishing anything
 * requires an explicit approval callable — without it the run stops as
 * `blocked` (a denied step is recorded, never silently skipped).
 */
export const runPlan = (plan, { execute = null, approve = null, now = null } = {}) => {
  const run = {
    run_id: `wf-${plan.workflow_id}-${(now ?? new Date()).toISOString()}`,
    workflow_id: plan.workflow_id,
    status: 'pending',
    steps: [],
  };
  const exec =
    execute ??
    ((step) => {
      const result = callTool(step.skill_id, step.inputs ?? {});
      if (result.status === 'error') throw new Error(`${step.skill_id}: ${result.caveats.join(' ')}`);
      return result;
    });

  run.status = 'running';
  for (const step of plan.steps) {
    const record = { step_id: step.step_id, skill_id: step.skill_id, status: 'pending' };
    run.steps.push(record);
    if (step.requires_approval && !(approve && approve(step))) {
      record.status = 'denied';
      record.error = 'approval gate: no explicit approval granted';
      run.status = 'blocked';
      return run;
    }
    try {
      record.output = exec(step);
      record.status = 'success';
    } catch (err) {
      record.status = 'failed';
      record.error = String(err.message ?? err);
      run.status = 'failed';
      return run;
    }
  }
  run.status = 'completed';
  return run;
};

/** Compose the intelligence report from a completed run. */
export const composeReport = (run) => {
  const byStep = Object.fromEntries(run.steps.map((s) => [s.step_id, s]));
  const digest = byStep.weekly_digest?.output?.data?.facts ?? null;
  const freshness = byStep.freshness?.output?.data ?? null;
  const recovery = byStep.recovery?.output?.data ?? null;
  return {
    generated_at: new Date().toISOString(),
    workflow: run.workflow_id,
    run_status: run.status,
    week: digest?.week ?? null,
    facts: digest,
    freshness,
    recovery,
    narrative_slots: byStep.weekly_digest?.output?.data?.narrative_slots ?? null,
    caveats: [
      ...(byStep.weekly_digest?.output?.caveats ?? []),
      ...(byStep.freshness?.output?.caveats ?? []),
    ],
  };
};

const main = () => {
  const argv = process.argv.slice(2);
  const plan = loadPlan();
  if (argv.includes('--plan-only')) {
    console.log(JSON.stringify(plan, null, 2));
    return 0;
  }
  const weekIdx = argv.indexOf('--week');
  if (weekIdx !== -1 && argv[weekIdx + 1]) {
    plan.steps = plan.steps.map((s) =>
      s.skill_id === 'get_weekly_digest' ? { ...s, inputs: { ...(s.inputs ?? {}), week: argv[weekIdx + 1] } } : s
    );
  }
  const run = runPlan(plan, { approve: () => true }); // local report: approval is implicit
  const report = composeReport(run);
  const outIdx = argv.indexOf('--out');
  const outPath = outIdx !== -1 && argv[outIdx + 1]
    ? path.resolve(argv[outIdx + 1])
    : path.join(ROOT, 'reports', `intelligence-${report.week ?? run.run_id}.json`);
  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf8');
  console.log(`weekly intelligence: ${run.status} → ${path.relative(ROOT, outPath)}`);
  console.log(`  week=${report.week} status=${run.status} steps=${run.steps.map((s) => s.status).join(',')}`);
  return run.status === 'completed' ? 0 : 1;
};

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) process.exit(main());

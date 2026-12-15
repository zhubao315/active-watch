#!/usr/bin/env python3
"""Unified Runtime bridge: execute the Weekly Intelligence plan via the
uSkill WorkflowRunner (v2.2+), bridging each step to the read-only Agent API.

This is the CANONICAL execution path for cross-project workflows:
uSkill Runtime owns plan loading, ordering, approval gates, checkpoints and
failure semantics; the Node side (tools/agent-api.mjs) owns data reading and
report adaptation only. The local Node runner (weekly-intelligence.mjs) is a
same-semantics fallback for machines without the uSkill checkout.

Usage:
  python3 tools/uskill-bridge.py [--plan workflows/weekly-intelligence.plan.json]
                                 [--uskill ../uSkill] [--out reports/…]

Exit codes: 0 = completed, 1 = failed/blocked, 3 = uSkill Runtime unavailable
            (honest degradation — never pretends the Runtime ran).
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--plan", default=str(ROOT / "workflows" / "weekly-intelligence.plan.json"))
    ap.add_argument("--uskill", default=os.environ.get("USKILL_ROOT", str(ROOT.parent / "uSkill")))
    ap.add_argument("--out", default=None)
    args = ap.parse_args()

    uskill_root = Path(args.uskill).resolve()
    if not (uskill_root / "core" / "uskills" / "orchestrator.py").exists():
        print(
            json.dumps(
                {
                    "runtime": "unavailable",
                    "reason": f"uSkill checkout not found at {uskill_root}",
                    "hint": "set USKILL_ROOT or clone zhubao315/uSkill as a sibling; the Node fallback runner has the same step semantics",
                },
                ensure_ascii=False,
            )
        )
        return 3

    sys.path.insert(0, str(uskill_root))
    from core.uskills.orchestrator import WorkflowPlan, WorkflowRunner  # noqa: PLC0415

    plan_dict = json.loads(Path(args.plan).read_text(encoding="utf-8"))
    plan = WorkflowPlan.from_dict(plan_dict)
    plan.validate()

    cli = ["node", str(ROOT / "tools" / "agent-api.mjs")]

    def executor(step, inputs):
        cmd = [*cli, step.skill_id]
        cmd += [f"--{k}={v}" for k, v in (inputs or {}).items()]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
        if proc.returncode not in (0, 2):
            raise RuntimeError(f"{step.skill_id} exited {proc.returncode}: {proc.stderr.strip()[:200]}")
        result = json.loads(proc.stdout)
        return {
            "tool_status": result["status"],
            "sample_count": result["sample_count"],
            "generated_at": result.get("generated_at"),
            "latest_data_date": result.get("latest_data_date"),
        }

    # Approval semantics (acceptance round 2): this plan is a READ-ONLY
    # report — every step is marked requires_approval=false in the plan, so
    # no approver is fabricated here. The runner still enforces gates for
    # any future step that declares requires_approval: without --approve
    # such a step is recorded as denied and the run blocks (exit 1).
    approve_flag = "--approve" in sys.argv[1:]

    gated = any(s.requires_approval for s in plan.steps)
    runner = WorkflowRunner(
        executor, approval=(lambda step: approve_flag) if gated else None
    )
    run = runner.execute(plan)

    payload = {
        "runtime": "uskills-workflow-runner",
        "runtime_version": _version(uskill_root),
        "run_id": run.run_id,
        "status": run.status.value,
        "steps": [
            {"step_id": o.step_id, "status": o.status.value, "output": o.output, "error": o.error}
            for o in run.outcomes.values()
        ],
    }
    text = json.dumps(payload, ensure_ascii=False, indent=2)
    if args.out:
        out = Path(args.out)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(text, encoding="utf-8")
    print(text)
    return 0 if run.status.value == "completed" else 1


def _version(uskill_root: Path) -> str:
    try:
        src = (uskill_root / "core" / "uskills" / "_version.py").read_text(encoding="utf-8")
        for line in src.splitlines():
            if line.startswith("__version__"):
                return line.split("=")[1].strip().strip('"\'')
    except OSError:
        pass
    return "unknown"


if __name__ == "__main__":
    raise SystemExit(main())

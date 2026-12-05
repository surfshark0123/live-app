process.env.AUTH_ALLOW_X_USER_ID = process.env.AUTH_ALLOW_X_USER_ID ?? "1";
/**
 * AC-V1 regression: runs existing S2/S3/S4/S6/S9 smokes + direct AC-01 points check.
 * Maps results to AC-01..AC-11; knownGaps are documented and do NOT fail the suite.
 * Exit non-zero only if an implemented AC fails.
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { app } from "../app.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

type AcId =
  | "AC-01"
  | "AC-02"
  | "AC-03"
  | "AC-04"
  | "AC-05"
  | "AC-06"
  | "AC-07"
  | "AC-08"
  | "AC-09"
  | "AC-10"
  | "AC-11";

type SmokeId =
  | "s2"
  | "s3"
  | "s4"
  | "s6-db"
  | "s6-http"
  | "s9"
  | "s10"
  | "ac01-direct";

interface SmokeResult {
  id: SmokeId;
  ok: boolean;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
}

const SMOKE_SCRIPTS: { id: SmokeId; file: string }[] = [
  { id: "s2", file: "s2-ledger-smoke.ts" },
  { id: "s3", file: "s3-questions-smoke.ts" },
  { id: "s4", file: "s4-answers-smoke.ts" },
  { id: "s6-db", file: "s6-confirmations-smoke.ts" },
  { id: "s6-http", file: "s6-confirmations-http-smoke.ts" },
  { id: "s9", file: "s9-smoke.ts" },
  { id: "s10", file: "s10-smoke.ts" },
];

/** Which smokes must pass for each implemented AC */
const AC_SMOKES: Record<AcId, SmokeId[]> = {
  "AC-01": ["s9", "ac01-direct"],
  "AC-02": ["s3", "s9"],
  "AC-03": ["s4"],
  "AC-04": ["s6-db", "s6-http", "s9"],
  "AC-05": ["s3", "s6-db", "s6-http"],
  "AC-06": ["s9"],
  "AC-07": ["s9"],
  "AC-08": ["s9"],
  "AC-09": ["s4"],
  "AC-10": ["s4"],
  "AC-11": ["s9", "s10"],
};

const KNOWN_GAPS = [
  {
    id: "GAP-01",
    item: "Points absolute numbers finalized",
    note: "Stub POINTS_*; Owner TBD — not a suite blocker",
  },
  {
    id: "GAP-02",
    item: "Real face blur / hard camera anti-cheat",
    note: "Only face_blur_applied stub; album ban not hard-locked",
  },
  {
    id: "GAP-03",
    item: "Queue-proxy / 代拿",
    note: "Backlog; modules/queue-proxy shell only",
  },
  {
    id: "GAP-04",
    item: "Cold start",
    note: "Backlog",
  },
  {
    id: "GAP-05",
    item: "Multi-category expansion",
    note: "v1 demo scoped to HK Disneyland crowd",
  },
  {
    id: "GAP-06",
    item: "Subscription",
    note: "Backlog",
  },
];

function runTsx(scriptRel: string): SmokeResult {
  const scriptPath = join(__dirname, scriptRel);
  const id = (SMOKE_SCRIPTS.find((s) => s.file === scriptRel)?.id ??
    "s2") as SmokeId;
  const started = Date.now();
  const r = spawnSync("pnpm", ["exec", "tsx", scriptPath], {
    cwd: join(__dirname, "../.."),
    encoding: "utf8",
    env: process.env,
    maxBuffer: 10 * 1024 * 1024,
  });
  return {
    id,
    ok: r.status === 0,
    exitCode: r.status,
    stdout: r.stdout ?? "",
    stderr: r.stderr ?? "",
    durationMs: Date.now() - started,
  };
}

async function runAc01Direct(): Promise<SmokeResult> {
  const started = Date.now();
  const logs: string[] = [];
  try {
    const health = await app.request("/health");
    const healthBody = (await health.json()) as {
      ok?: boolean;
      stage?: string;
    };
    if (health.status !== 200 || !healthBody.ok) {
      throw new Error(`health status ${health.status} body=${JSON.stringify(healthBody)}`);
    }
    if (healthBody.stage !== "S10" && healthBody.stage !== "S9") {
      throw new Error(`health stage want S10 (or S9) got ${healthBody.stage}`);
    }
    logs.push("health_ok");

    const points = await app.request("/v1/config/points");
    const pointsBody = (await points.json()) as Record<string, unknown>;
    if (points.status !== 200) {
      throw new Error(`points config status ${points.status}`);
    }
    // Stub shape: urgency prices or nested config — accept either flat or known keys
    const hasStub =
      "urgency" in pointsBody ||
      "urgencyLow" in pointsBody ||
      "POINTS_URGENCY_LOW" in pointsBody ||
      "answerRewardRatio" in pointsBody ||
      "confirmReward" in pointsBody ||
      "note" in pointsBody;
    if (!hasStub) {
      // still ok if object is non-empty config
      if (Object.keys(pointsBody).length < 2) {
        throw new Error(`points config unexpectedly empty: ${JSON.stringify(pointsBody)}`);
      }
    }
    logs.push("points_config_ok");
    console.log(
      JSON.stringify(
        { ok: true, stage: "AC-01-direct", checks: logs, pointsKeys: Object.keys(pointsBody) },
        null,
        2,
      ),
    );
    return {
      id: "ac01-direct",
      ok: true,
      exitCode: 0,
      stdout: logs.join("\n"),
      stderr: "",
      durationMs: Date.now() - started,
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(msg);
    return {
      id: "ac01-direct",
      ok: false,
      exitCode: 1,
      stdout: logs.join("\n"),
      stderr: msg,
      durationMs: Date.now() - started,
    };
  }
}

async function main() {
  const results: SmokeResult[] = [];

  console.log("=== AC-V1 regression — running smokes sequentially ===\n");

  for (const s of SMOKE_SCRIPTS) {
    console.log(`--- ${s.id}: ${s.file} ---`);
    const r = runTsx(s.file);
    results.push(r);
    if (r.stdout.trim()) console.log(r.stdout.trim());
    if (r.stderr.trim()) console.error(r.stderr.trim());
    console.log(
      r.ok
        ? `PASS ${s.id} (${r.durationMs}ms)`
        : `FAIL ${s.id} exit=${r.exitCode} (${r.durationMs}ms)`,
    );
    console.log("");
  }

  console.log("--- ac01-direct: /health + /v1/config/points ---");
  const ac01 = await runAc01Direct();
  results.push(ac01);
  console.log(
    ac01.ok
      ? `PASS ac01-direct (${ac01.durationMs}ms)`
      : `FAIL ac01-direct (${ac01.durationMs}ms)`,
  );
  console.log("");

  const byId = Object.fromEntries(results.map((r) => [r.id, r])) as Record<
    SmokeId,
    SmokeResult
  >;

  const passed: AcId[] = [];
  const failed: { id: AcId; reason: string }[] = [];

  for (const [ac, smokes] of Object.entries(AC_SMOKES) as [AcId, SmokeId[]][]) {
    const bad = smokes.filter((sid) => !byId[sid]?.ok);
    if (bad.length === 0) {
      passed.push(ac);
    } else {
      failed.push({
        id: ac,
        reason: `dependent smoke(s) failed: ${bad.join(", ")}`,
      });
    }
  }

  const knownGaps = KNOWN_GAPS.map((g) => g.id);
  const ok = failed.length === 0;

  const summary = {
    ok,
    stage: "AC-V1" as const,
    passed,
    failed: failed.map((f) => `${f.id}: ${f.reason}`),
    knownGaps,
    knownGapDetails: KNOWN_GAPS,
    smokes: results.map((r) => ({
      id: r.id,
      ok: r.ok,
      exitCode: r.exitCode,
      durationMs: r.durationMs,
    })),
  };

  console.log("=== AC-V1 summary ===");
  console.log(JSON.stringify(summary, null, 2));

  if (!ok) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

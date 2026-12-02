/**
 * Demo users for the M1 / smoke script (A=提問者, B=回答者, C=確認者).
 * Default: insert if missing; do not overwrite balances in production.
 * Set SEED_RESET=1 to reset display name, balance and trust score.
 */
import { createDb } from "./client.js";
import { users } from "./schema.js";

const SEED_USERS = [
  {
    id: "user_ask_a",
    displayName: "提問者 A",
    pointsBalance: 500,
  },
  {
    id: "user_ans_b",
    displayName: "回答者 B",
    pointsBalance: 100,
  },
  {
    id: "user_cfm_c",
    displayName: "確認者 C",
    pointsBalance: 100,
  },
] as const;

async function main() {
  const db = createDb(process.env.DATABASE_URL ?? "file:./data/local.db");
  const now = new Date().toISOString();
  const reset = process.env.SEED_RESET === "1";

  for (const u of SEED_USERS) {
    const values = {
      id: u.id,
      displayName: u.displayName,
      pointsBalance: u.pointsBalance,
      trustScore: 100,
      createdAt: now,
    };
    if (reset) {
      await db
        .insert(users)
        .values(values)
        .onConflictDoUpdate({
          target: users.id,
          set: {
            displayName: u.displayName,
            pointsBalance: u.pointsBalance,
            trustScore: 100,
          },
        });
    } else {
      await db.insert(users).values(values).onConflictDoNothing();
    }
  }

  const rows = await db.select().from(users);
  console.log(
    JSON.stringify(
      {
        ok: true,
        stage: "S1",
        seedReset: reset,
        users: rows.map((r) => ({
          id: r.id,
          displayName: r.displayName,
          pointsBalance: r.pointsBalance,
          trustScore: r.trustScore,
        })),
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

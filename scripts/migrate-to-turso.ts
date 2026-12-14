import { createClient } from "@libsql/client";

try {
  process.loadEnvFile(".env.local");
} catch {
  // .env.local is optional if env vars are set in the shell
}

async function main() {
  const sourceUrl = process.env.LOCAL_DATABASE_URL || "file:./daybreak.db";
  const targetUrl = process.env.DATABASE_URL || process.env.TURSO_DATABASE_URL;
  const targetToken =
    process.env.DATABASE_AUTH_TOKEN || process.env.TURSO_AUTH_TOKEN;

  if (!targetUrl || !targetUrl.startsWith("libsql://")) {
    console.error(
      "Set DATABASE_URL=libsql://... and DATABASE_AUTH_TOKEN=... before running migrate:turso.",
    );
    process.exit(1);
  }

  const local = createClient({ url: sourceUrl });
  const remote = createClient({ url: targetUrl, authToken: targetToken });

  await remote.executeMultiple(`
    CREATE TABLE IF NOT EXISTS plans(
      owner TEXT NOT NULL, month TEXT NOT NULL, version INTEGER NOT NULL, settings TEXT NOT NULL,
      PRIMARY KEY(owner,month));
    CREATE TABLE IF NOT EXISTS expenses(
      owner TEXT NOT NULL, month TEXT NOT NULL, id TEXT NOT NULL,
      cat TEXT NOT NULL, who TEXT NOT NULL, val INTEGER NOT NULL CHECK (val>0 AND val<=50000000),
      note TEXT NOT NULL, date TEXT NOT NULL, created INTEGER NOT NULL,
      PRIMARY KEY(owner,month,id),
      FOREIGN KEY(owner,month) REFERENCES plans(owner,month) ON DELETE CASCADE);
    CREATE INDEX IF NOT EXISTS chronological ON expenses(owner,month,date DESC,created DESC);
  `);

  const plans = (await local.execute("SELECT owner, month, version, settings FROM plans")).rows;
  const expenses = (
    await local.execute(
      "SELECT owner, month, id, cat, who, val, note, date, created FROM expenses",
    )
  ).rows;

  const tx = await remote.transaction("write");
  try {
    for (const p of plans) {
      await tx.execute({
        sql: "INSERT INTO plans(owner,month,version,settings) VALUES(?,?,?,?) ON CONFLICT(owner,month) DO UPDATE SET version=excluded.version, settings=excluded.settings",
        args: [String(p.owner), String(p.month), Number(p.version), String(p.settings)],
      });
    }
    for (const e of expenses) {
      await tx.execute({
        sql: "INSERT OR REPLACE INTO expenses(owner,month,id,cat,who,val,note,date,created) VALUES(?,?,?,?,?,?,?,?,?)",
        args: [
          String(e.owner),
          String(e.month),
          String(e.id),
          String(e.cat),
          String(e.who),
          Number(e.val),
          String(e.note),
          String(e.date),
          Number(e.created),
        ],
      });
    }
    await tx.commit();
  } finally {
    tx.close();
  }

  console.log(
    `Migrated ${plans.length} plan(s) and ${expenses.length} expense(s) from ${sourceUrl} to ${targetUrl}.`,
  );
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});

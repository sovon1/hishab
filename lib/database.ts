import { createClient, type Client, type Transaction } from "@libsql/client";
import {
  apply,
  initial,
  roll,
  seedPreviousDemoMonth,
  totals,
  type Action,
  type Budget,
  type Expense,
} from "./budget";

let connection: Promise<Client> | undefined;
let connectedUrl: string | undefined;

async function connect(url: string) {
  const client = createClient({
    url,
    authToken:
      process.env.DATABASE_AUTH_TOKEN ||
      process.env.TURSO_AUTH_TOKEN ||
      undefined,
  });
  if (url.startsWith("file:")) {
    await client.execute("PRAGMA busy_timeout = 5000");
    await client.execute("PRAGMA foreign_keys = ON");
  }
  await client.executeMultiple(`
 CREATE TABLE IF NOT EXISTS plans(
 owner TEXT NOT NULL, month TEXT NOT NULL, version INTEGER NOT NULL, settings TEXT NOT NULL, PRIMARY KEY(owner,month));
 CREATE TABLE IF NOT EXISTS expenses(
 owner TEXT NOT NULL,month TEXT NOT NULL,id TEXT NOT NULL,
 cat TEXT NOT NULL,who TEXT NOT NULL,val INTEGER NOT NULL CHECK (val>0 AND val<=50000000),
 note TEXT NOT NULL,date TEXT NOT NULL,created INTEGER NOT NULL,
 unexpected INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(owner,month,id), FOREIGN KEY(owner,month) REFERENCES plans(owner,month) ON DELETE CASCADE);
 CREATE INDEX IF NOT EXISTS chronological ON expenses(owner,month,date DESC,created DESC);

 CREATE TABLE IF NOT EXISTS users(
 id TEXT PRIMARY KEY,
 email TEXT NOT NULL UNIQUE,
 name TEXT NOT NULL,
 password_hash TEXT,
 google_id TEXT UNIQUE,
 avatar_url TEXT,
 created_at INTEGER NOT NULL);

 CREATE TABLE IF NOT EXISTS households(
 id TEXT PRIMARY KEY,
 name_en TEXT NOT NULL,
 name_bn TEXT NOT NULL,
 created_by TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 FOREIGN KEY(created_by) REFERENCES users(id) ON DELETE CASCADE);

 CREATE TABLE IF NOT EXISTS household_members(
 household_id TEXT NOT NULL,
 user_id TEXT NOT NULL,
 role TEXT NOT NULL CHECK (role IN ('owner','parent','member')),
 member_id TEXT,
 joined_at INTEGER NOT NULL,
 PRIMARY KEY(household_id, user_id),
 FOREIGN KEY(household_id) REFERENCES households(id) ON DELETE CASCADE,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE);
 CREATE INDEX IF NOT EXISTS idx_household_members_user ON household_members(user_id);

 CREATE TABLE IF NOT EXISTS sessions(
 token_hash TEXT PRIMARY KEY,
 user_id TEXT NOT NULL,
 active_household_id TEXT,
 expires_at INTEGER NOT NULL,
 created_at INTEGER NOT NULL,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
 FOREIGN KEY(active_household_id) REFERENCES households(id) ON DELETE SET NULL);
 CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

 CREATE TABLE IF NOT EXISTS invites(
 code TEXT PRIMARY KEY,
 household_id TEXT NOT NULL,
 role TEXT NOT NULL CHECK (role IN ('parent','member')),
 created_by TEXT NOT NULL,
 expires_at INTEGER NOT NULL,
 max_uses INTEGER NOT NULL DEFAULT 10,
 uses INTEGER NOT NULL DEFAULT 0,
 revoked INTEGER NOT NULL DEFAULT 0,
 created_at INTEGER NOT NULL,
 FOREIGN KEY(household_id) REFERENCES households(id) ON DELETE CASCADE,
 FOREIGN KEY(created_by) REFERENCES users(id) ON DELETE CASCADE);
 CREATE INDEX IF NOT EXISTS idx_invites_household ON invites(household_id);
`);
  // Backward-compatible migration for existing SQLite / Turso databases.
  try {
    await client.execute(
      "ALTER TABLE expenses ADD COLUMN unexpected INTEGER NOT NULL DEFAULT 0",
    );
  } catch {
    // Column already exists.
  }
  return client;
}

export async function getClient(): Promise<Client> {
  const url =
    process.env.DATABASE_URL ||
    process.env.TURSO_DATABASE_URL ||
    "file:./daybreak.db";
  if (connectedUrl !== url) {
    connection = undefined;
    connectedUrl = url;
  }
  return (connection ??= connect(url).catch((e) => {
    connection = undefined;
    connectedUrl = undefined;
    throw e;
  }));
}

// Local libSQL write transactions must not overlap on a single connection.
let queue = Promise.resolve();

export function withWriteTx<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const client = await getClient();
    const tx = await client.transaction("write");
    try {
      const result = await fn(tx);
      await tx.commit();
      return result;
    } finally {
      tx.close();
    }
  });
  queue = run.then(
    () => {},
    () => {},
  );
  return run;
}

export async function saveBudgetInTx(
  tx: Transaction,
  owner: string,
  b: Budget,
  a?: Action,
) {
  const { rows, version, ...settings } = b,
    month = b.date.slice(0, 7);
  await tx.execute({
    sql: "INSERT INTO plans(owner,month,version,settings) VALUES(?,?,?,?) ON CONFLICT(owner,month) DO UPDATE SET settings=excluded.settings,version=excluded.version",
    args: [owner, month, version, JSON.stringify(settings)],
  });
  if (!a || a.type === "reset")
    await tx.execute({
      sql: "DELETE FROM expenses WHERE owner=? AND month=?",
      args: [owner, month],
    });
  if (a?.type === "remove")
    await tx.execute({
      sql: "DELETE FROM expenses WHERE owner=? AND month=? AND id=?",
      args: [owner, month, a.id],
    });
  const changed =
    !a || a.type === "reset"
      ? rows
      : a.type === "expense"
        ? rows.filter((r) => r.id === a.entry.id)
        : a.type === "expenses"
          ? rows.filter((r) => a.entries.some((e) => e.id === r.id))
          : [];
  if (changed.length)
    await tx.batch(
      changed.map((r) => ({
        sql: "INSERT OR REPLACE INTO expenses(owner,month,id,cat,who,val,note,date,created,unexpected) VALUES (?,?,?,?,?,?,?,?,?,?)",
        args: [
          owner,
          month,
          r.id,
          r.cat,
          r.who,
          r.val,
          r.note,
          r.date,
          r.created,
          r.unexpected ? 1 : 0,
        ],
      })),
    );
}

export async function loadBudgetInTx(
  tx: Transaction,
  owner: string,
  date: string,
): Promise<{ data: Budget; needsSave: boolean }> {
  const month = date.slice(0, 7);
  const [row] = (
    await tx.execute({
      sql: "SELECT month,version,settings FROM plans WHERE owner=? AND month<=? ORDER BY month DESC LIMIT 1",
      args: [owner, month],
    })
  ).rows;
  let data: Budget;
  if (!row) data = initial(date);
  else {
    const expenses =
      row.month === month
        ? (
            await tx.execute({
              sql: "SELECT id,cat,who,val,note,date,created,unexpected FROM expenses WHERE owner=? AND month=? ORDER BY date DESC,created DESC",
              args: [owner, month],
            })
          ).rows.map((r) => ({
            id: String(r.id),
            cat: String(r.cat),
            who: String(r.who),
            val: Number(r.val),
            note: String(r.note),
            date: String(r.date),
            created: Number(r.created),
            ...(Number(r.unexpected) ? { unexpected: true } : {}),
          }) as Expense)
        : [];
    data = roll(
      {
        ...JSON.parse(String(row.settings)),
        version: Number(row.version),
        rows: expenses,
      },
      date,
    );
  }
  return { data, needsSave: !row || row.month !== month };
}

export function access(
  owner: string,
  date: string,
  command?: { version: number; date: string; action: Action },
) {
  return withWriteTx(async (tx) => {
    const { data: loaded, needsSave } = await loadBudgetInTx(tx, owner, date);
    let data = loaded;
    if (needsSave) {
      // For brand-new demo households, also seed the prior month so month comparison works immediately.
      if (data.demo && data.version === 0) {
        const [anyPrior] = (
          await tx.execute({
            sql: "SELECT 1 FROM plans WHERE owner=? LIMIT 1",
            args: [owner],
          })
        ).rows;
        if (!anyPrior) {
          await saveBudgetInTx(tx, owner, seedPreviousDemoMonth(date));
        }
      }
      await saveBudgetInTx(tx, owner, data);
    }
    if (command) {
      if (command.version !== data.version || command.date !== date)
        throw Error("stale");
      data = apply(data, command.action);
      await saveBudgetInTx(tx, owner, data, command.action);
    }
    return data;
  });
}

export type MonthSummary = {
  month: string;
  spent: number;
  pool: number;
  income: number;
  savings: number;
  count: number;
};

export async function listMonths(owner: string): Promise<MonthSummary[]> {
  const client = await getClient();
  const plans = (
    await client.execute({
      sql: "SELECT month, version, settings FROM plans WHERE owner=? ORDER BY month DESC LIMIT 24",
      args: [owner],
    })
  ).rows;
  if (!plans.length) return [];

  const totalsRows = (
    await client.execute({
      sql: "SELECT month, SUM(val) AS spent, COUNT(*) AS cnt FROM expenses WHERE owner=? GROUP BY month",
      args: [owner],
    })
  ).rows;
  const spentMap = new Map(
    totalsRows.map((r) => [
      String(r.month),
      { spent: Number(r.spent ?? 0), count: Number(r.cnt ?? 0) },
    ]),
  );

  return plans.map((p) => {
    const month = String(p.month);
    const settings = JSON.parse(String(p.settings)) as Omit<
      Budget,
      "rows" | "version"
    >;
    const t = totals({ ...settings, version: Number(p.version), rows: [] });
    const stat = spentMap.get(month) ?? { spent: 0, count: 0 };
    return {
      month,
      spent: stat.spent,
      pool: t.pool,
      income: settings.income,
      savings: settings.savings,
      count: stat.count,
    };
  });
}

export async function getMonthBudget(
  owner: string,
  month: string,
): Promise<Budget | null> {
  if (!/^\d{4}-\d{2}$/.test(month)) return null;
  const client = await getClient();
  const [row] = (
    await client.execute({
      sql: "SELECT month, version, settings FROM plans WHERE owner=? AND month=? LIMIT 1",
      args: [owner, month],
    })
  ).rows;
  if (!row) return null;
  const expenses = (
    await client.execute({
      sql: "SELECT id,cat,who,val,note,date,created,unexpected FROM expenses WHERE owner=? AND month=? ORDER BY date DESC,created DESC",
      args: [owner, month],
    })
  ).rows.map((r) => ({
    id: String(r.id),
    cat: String(r.cat),
    who: String(r.who),
    val: Number(r.val),
    note: String(r.note),
    date: String(r.date),
    created: Number(r.created),
    ...(Number(r.unexpected) ? { unexpected: true } : {}),
  }) as Expense);
  return {
    ...JSON.parse(String(row.settings)),
    version: Number(row.version),
    rows: expenses,
  };
}

export async function getPlanVersion(owner: string, date: string): Promise<number> {
  const client = await getClient();
  const month = date.slice(0, 7);
  const [row] = (
    await client.execute({
      sql: "SELECT version FROM plans WHERE owner=? AND month=? LIMIT 1",
      args: [owner, month],
    })
  ).rows;
  return row ? Number(row.version) : -1;
}

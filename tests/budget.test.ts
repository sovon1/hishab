import test from "node:test";
import assert from "node:assert/strict";
import {
  apply,
  initial,
  insights,
  dayInDhaka,
  totals,
  roll,
  type Action,
} from "../lib/budget";
import { parse } from "../lib/parse";
import { access, getMonthBudget, listMonths } from "../lib/database";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const date = "2026-12-14";
const b = initial(date);
const buy: Action = {
  type: "expense",
  entry: {
    date,
    id: "b1",
    val: 850,
    cat: "grocery",
    who: "amma",
    note: "বাজার",
  },
  edit: false,
};
test("daily calculation deducts today once and reserves all bills", () => {
  const t = totals(b);
  assert.equal(t.remaining, 19650);
  assert.equal(t.allowance, 1100);
  assert.equal(t.left, 950);
  assert.equal(
    totals(apply(b, { ...b.bills[1], type: "bill", paid: true })).remaining,
    t.remaining,
  );
  const after = totals(apply(b, buy));
  assert.equal(after.left, 100);
  assert.equal(after.cats[0].left, -250);
});
test("edits, undo, invalid amounts and duplicate guard", () => {
  const first = apply(b, buy);
  assert.throws(
    () => apply(first, { ...buy, entry: { ...buy.entry, id: "b2" } }),
    /duplicate/,
  );
  assert.equal(
    totals(
      apply(first, { ...buy, entry: { ...buy.entry, val: 30 }, edit: true }),
    ).left,
    920,
  );
  assert.equal(totals(apply(first, { type: "remove", id: "b1" })).left, 950);
  for (const val of [-5, 0, 2.5, 50000001, NaN, Infinity])
    assert.throws(() => apply(b, { ...buy, entry: { ...buy.entry, val } }));
  assert.throws(() =>
    apply(b, { ...buy, entry: { ...buy.entry, who: "missing" } }),
  );
  assert.throws(() =>
    apply(b, { ...buy, entry: { ...buy.entry, date: "2026-12-15" } }),
  );
});
test("conserved budgets and guarded transfers", () => {
  const a: Action = {
    type: "transfer",
    from: "dining",
    to: "grocery",
    amount: 250,
  };
  const moved = apply(apply(b, buy), a);
  assert.equal(totals(moved).unallocated, 0);
  assert.equal(totals(moved).cats[0].left, 0);
  assert.throws(() => apply(b, { ...a, amount: 3101 }), /funds/);
  assert.throws(() => apply(b, { ...a, from: "grocery" }), /funds/);
});
test("Dhaka cutoff, leap day and empty month", () => {
  assert.equal(dayInDhaka(Date.parse("2028-02-28T18:00:00Z")), "2028-02-29");
  assert.equal(totals(initial("2028-02-29")).leftDays, 1);
  const next = roll(b, "2027-01-01");
  assert.equal(next.rows.length, 0);
  assert.ok(next.bills.every((x) => !x.paid));
  assert.equal(totals(initial(date, false)).allowance, 0);
});
test("Bangla and English entry and rejection of malformed numbers", () => {
  assert.equal(parse("বাজার ৮৫০").cat, "grocery");
  assert.equal(parse("বাজার ৮৫০").val, 850);
  assert.equal(parse("৫০ টাকা রিকশা").cat, "transport");
  assert.equal(parse("rickshaw 250+80").val, 330);
  assert.equal(parse("মুরগি চারশো টাকা").val, 400);
  for (const t of ["-80", "+40", "10.40", "1e3", "1 2", "zero", "850-900"])
    assert.equal(parse(t).val, 0);
});
test("libSQL saves changes, isolates sessions and rejects competing edits", async () => {
  process.env.DATABASE_URL =
    "file:" +
    join(mkdtempSync(join(tmpdir(), "daybreak-")), "test.db").replaceAll(
      "\\",
      "/",
    );
  const a = await access("a", date),
    cmd = { version: a.version, date, action: buy };
  const both = await Promise.allSettled([
    access("a", date, cmd),
    access("a", date, cmd),
  ]);
  assert.equal(both.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(totals(await access("a", date)).left, 100);
  assert.equal(totals(await access("b", date)).left, 950);
  await assert.rejects(
    access("a", date, {
      version: 1,
      date,
      action: { type: "transfer", from: "grocery", to: "dining", amount: 10 },
    }),
    /funds/,
  );
  assert.equal((await access("a", date)).version, 1);
  const next = await access("a", "2027-01-01");
  assert.equal(next.rows.length, 0);
  assert.equal(totals(await access("a", date)).left, 100);
});
test("insights forecast, rebalance suggestion, frequent items, bill due dates, and full CRUD", async () => {
  const over = apply(b, buy);
  const ins = insights(over);
  assert.ok(ins.dailyAvg > 0);
  assert.ok(ins.byMember.length >= 4);
  assert.equal(ins.upcomingBills[0]?.id, "utilities");
  assert.equal(ins.rebalance?.to.id, "grocery");
  assert.equal(ins.rebalance?.amount, 250);

  // Unexpected expense + frequent item learning
  const withUnexpected = apply(over, {
    type: "expense",
    edit: false,
    confirm: true,
    entry: {
      id: "u1",
      cat: "health",
      who: "amma",
      val: 500,
      note: "Medicine",
      date,
      unexpected: true,
    },
  });
  const withRepeat = apply(withUnexpected, {
    type: "expense",
    edit: false,
    confirm: true,
    entry: {
      id: "u2",
      cat: "health",
      who: "amma",
      val: 500,
      note: "Medicine",
      date,
    },
  });
  const ins2 = insights(withRepeat);
  assert.equal(ins2.unexpectedTotal, 500);
  assert.equal(ins2.unexpectedCount, 1);
  assert.ok(ins2.frequent.some((f) => f.note === "Medicine"));

  // Delete bill and category (blocking in-use categories)
  const noBill = apply(b, { type: "removeBill", id: "education" });
  assert.equal(noBill.bills.length, 2);
  assert.throws(
    () => apply(b, { type: "removeCategory", id: "grocery" }),
    /in_use/,
  );
  const noHealth = apply(b, { type: "removeCategory", id: "health" });
  assert.equal(noHealth.categories.length, 4);

  // Multi-month archive seeded & queryable in libSQL
  process.env.DATABASE_URL =
    "file:" +
    join(mkdtempSync(join(tmpdir(), "daybreak-months-")), "test.db").replaceAll(
      "\\",
      "/",
    );
  const current = await access("fam1", date);
  await access("fam1", date, {
    version: current.version,
    date,
    action: {
      type: "expense",
      edit: false,
      entry: {
        id: "unexp1",
        cat: "health",
        who: "amma",
        val: 320,
        note: "Napa",
        date,
        unexpected: true,
      },
    },
  });
  const months = await listMonths("fam1");
  assert.equal(months.length, 2);
  assert.equal(months[0].month, "2026-12");
  assert.equal(months[1].month, "2026-11");
  const nov = await getMonthBudget("fam1", "2026-11");
  assert.ok(nov && nov.rows.length > 0);
  const dec = await getMonthBudget("fam1", "2026-12");
  assert.equal(
    dec?.rows.find((r) => r.id === "unexp1")?.unexpected,
    true,
  );
});

test("atomic batch expenses save multiple scanned items in one transaction", async () => {
  process.env.DATABASE_URL =
    "file:" +
    join(mkdtempSync(join(tmpdir(), "daybreak-batch-")), "test.db").replaceAll(
      "\\",
      "/",
    );
  const start = await access("batch1", date);
  const after = await access("batch1", date, {
    version: start.version,
    date,
    action: {
      type: "expenses",
      entries: [
        { id: "s1", cat: "grocery", who: "amma", val: 450, note: "Fish", date },
        { id: "s2", cat: "grocery", who: "amma", val: 180, note: "Vegetables", date },
        { id: "s3", cat: "health", who: "abba", val: 120, note: "Medicine", date, unexpected: true },
      ],
    },
  });
  assert.equal(after.version, start.version + 1);
  const reloaded = await access("batch1", date);
  assert.ok(reloaded.rows.some((r) => r.id === "s1" && r.val === 450));
  assert.ok(reloaded.rows.some((r) => r.id === "s2" && r.val === 180));
  assert.ok(reloaded.rows.some((r) => r.id === "s3" && r.unexpected === true));
});

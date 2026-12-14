import test from "node:test";
import assert from "node:assert/strict";
import {
  apply,
  initial,
  dayInDhaka,
  totals,
  roll,
  type Action,
} from "../lib/budget";
import { parse } from "../lib/parse";
import { access } from "../lib/database";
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

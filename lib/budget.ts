import { z } from "zod";
export const dayInDhaka = (ms = Date.now()) =>
  new Date(ms + 6 * 3600000).toISOString().slice(0, 10);
export const daysInMonth = (date: string) =>
  new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7), 0)).getUTCDate();
export const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
const key = z.string().regex(/^[a-zA-Z0-9_-]{1,48}$/);
const name = z.string().trim().min(1).max(32);
const money = z.number().int().min(0).max(100000000);
const value = money.min(1).max(50000000);
const dueDay = z.number().int().min(1).max(31).optional();
const pair = z.object({ en: name, bn: name });
const item = z.object({
  id: key,
  cat: key,
  who: key,
  val: value,
  note: z.string().trim().max(100),
  date: z.iso.date(),
  unexpected: z.boolean().optional(),
});
export const operation = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("expense"),
    entry: item,
    edit: z.boolean(),
    confirm: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("expenses"),
    entries: z.array(item).min(1).max(20),
  }),
  z.object({ type: z.literal("remove"), id: key }),
  z.object({
    type: z.literal("plan"),
    ...pair.shape,
    income: money,
    savings: money,
  }),
  z.object({ type: z.literal("member"), id: key, ...pair.shape }),
  z.object({ type: z.literal("retire"), id: key }),
  z.object({
    type: z.literal("category"),
    id: key,
    ...pair.shape,
    limit: money,
  }),
  z.object({ type: z.literal("removeCategory"), id: key }),
  z.object({
    type: z.literal("bill"),
    id: key,
    ...pair.shape,
    amount: money,
    paid: z.boolean(),
    dueDay,
  }),
  z.object({ type: z.literal("removeBill"), id: key }),
  z.object({ type: z.literal("transfer"), from: key, to: key, amount: value }),
  z.object({ type: z.literal("reset"), demo: z.boolean() }),
]);
export type Action = z.infer<typeof operation>;
export type Label = z.infer<typeof pair>;
export type Expense = z.infer<typeof item> & { created: number };
export type Budget = Label & {
  version: number;
  date: string;
  demo: boolean;
  income: number;
  savings: number;
  members: (Label & { id: string; active: boolean })[];
  categories: (Label & { id: string; limit: number })[];
  bills: (Label & { id: string; amount: number; paid: boolean; dueDay?: number })[];
  transfers: { from: string; to: string; amount: number; date: string }[];
  rows: Expense[];
};
export function initial(date: string, demo = true): Budget {
  const model: Budget = {
    date,
    version: 0,
    demo,
    en: demo ? "Rahman family" : "My family",
    bn: demo ? "রহমান পরিবার" : "আমার পরিবার",
    income: demo ? 65000 : 0,
    savings: demo ? 8000 : 0,
    members: demo
      ? [
          ["amma", "Amma", "আম্মা"],
          ["abba", "Abba", "আব্বা"],
          ["sovon", "Sovon", "শোভন"],
          ["raisa", "Raisa", "রাইসা"],
        ].map(([id, en, bn]) => ({ id, en, bn, active: true }))
      : [{ id: "me", en: "Me", bn: "আমি", active: true }],
    categories: [
      ["grocery", "Groceries", "বাজার"],
      ["transport", "Transport", "যাতায়াত"],
      ["dining", "Tea & snacks", "চা ও নাস্তা"],
      ["health", "Health", "চিকিৎসা"],
      ["other", "Other", "অন্যান্য"],
    ].map(([id, en, bn], j) => ({
      id,
      en,
      bn,
      limit: demo ? [8000, 4500, 3500, 4000, 8000][j] : 0,
    })),
    bills: [
      ["rent", "Rent", "বাসা ভাড়া", 5],
      ["utilities", "Utilities", "বিল", 15],
      ["education", "Education", "পড়াশোনা", 10],
    ].map(([id, en, bn, due], j) => ({
      id: String(id),
      en: String(en),
      bn: String(bn),
      paid: demo && j !== 1,
      amount: demo ? [18000, 4500, 6500][j] : 0,
      dueDay: Number(due),
    })),
    rows: [],
    transfers: [],
  };
  if (!demo) return model;
  const day = +date.slice(-2);
  function seed(
    d: number,
    cat: string,
    who: string,
    val: number,
    note: string,
    hour: number,
    unexpected = false,
  ) {
    const when = date.slice(0, 8) + String(d).padStart(2, "0");
    model.rows.unshift({
      id: "demo" + model.rows.length,
      who,
      cat,
      val,
      note,
      date: when,
      created: Date.parse(when + "T00:00:00+06:00") + hour * 3600000,
      ...(unexpected ? { unexpected: true } : {}),
    });
  }
  if (day > 1) {
    let prev = 0;
    [
      550, 800, 1600, 1990, 2140, 2450, 4200, 4600, 5200, 5650, 6000, 7500,
      8200,
    ].forEach((total, i) => {
      const d = 1 + Math.floor((i * (day - 1)) / 13);
      let diff = total - prev;
      prev = total;
      if (i === 0) {
        seed(d, "transport", "sovon", 440, "Bus pass", 8);
        diff -= 440;
      }
      if (i === 2) {
        seed(d, "dining", "raisa", 360, "Snacks", 9);
        diff -= 360;
      }
      seed(
        d,
        "grocery",
        i % 2 ? "abba" : "amma",
        diff,
        ["Rice", "Vegetables", "Fish", "Milk", "Eggs", "Fruit"][i % 6],
        10 + i / 2,
      );
    });
  }
  seed(day, "transport", "abba", 50, "Bus fare", 8);
  seed(day, "dining", "sovon", 40, "Tea & snacks", 9);
  seed(day, "transport", "amma", 60, "Rickshaw", 10);
  return model;
}
export function previousMonthDate(date: string): string {
  const y = +date.slice(0, 4);
  const m = +date.slice(5, 7);
  const prevY = m === 1 ? y - 1 : y;
  const prevM = m === 1 ? 12 : m - 1;
  const ym = `${String(prevY).padStart(4, "0")}-${String(prevM).padStart(2, "0")}`;
  const lastDay = daysInMonth(`${ym}-01`);
  return `${ym}-${String(lastDay).padStart(2, "0")}`;
}
export function seedPreviousDemoMonth(currentDate: string): Budget {
  const prevDate = previousMonthDate(currentDate);
  const base = initial(prevDate, false);
  base.demo = true;
  base.en = "Rahman family";
  base.bn = "রহমান পরিবার";
  base.income = 65000;
  base.savings = 8000;
  base.members = [
    ["amma", "Amma", "আম্মা"],
    ["abba", "Abba", "আব্বা"],
    ["sovon", "Sovon", "শোভন"],
    ["raisa", "Raisa", "রাইসা"],
  ].map(([id, en, bn]) => ({ id, en, bn, active: true }));
  base.categories = [
    ["grocery", "Groceries", "বাজার", 8000],
    ["transport", "Transport", "যাতায়াত", 4500],
    ["dining", "Tea & snacks", "চা ও নাস্তা", 3500],
    ["health", "Health", "চিকিৎসা", 4000],
    ["other", "Other", "অন্যান্য", 8000],
  ].map(([id, en, bn, limit]) => ({
    id: String(id),
    en: String(en),
    bn: String(bn),
    limit: Number(limit),
  }));
  base.bills = [
    ["rent", "Rent", "বাসা ভাড়া", 18000, 5],
    ["utilities", "Utilities", "বিল", 4500, 15],
    ["education", "Education", "পড়াশোনা", 6500, 10],
  ].map(([id, en, bn, amount, due]) => ({
    id: String(id),
    en: String(en),
    bn: String(bn),
    amount: Number(amount),
    paid: true,
    dueDay: Number(due),
  }));
  const ym = prevDate.slice(0, 7);
  const items: [number, string, string, number, string, boolean?][] = [
    [2, "grocery", "amma", 2400, "Rice"],
    [5, "transport", "abba", 1200, "Bus pass"],
    [8, "grocery", "abba", 1950, "Fish"],
    [11, "health", "amma", 1650, "Medicine", true],
    [14, "dining", "raisa", 980, "Snacks"],
    [18, "grocery", "amma", 2200, "Vegetables"],
    [21, "transport", "sovon", 1350, "Rickshaw"],
    [24, "other", "abba", 2800, "Books & supplies"],
    [27, "grocery", "amma", 1850, "Milk"],
    [28, "dining", "sovon", 820, "Tea & snacks"],
  ];
  base.rows = items
    .map(([d, cat, who, val, note, unexpected], i) => {
      const when = `${ym}-${String(d).padStart(2, "0")}`;
      return {
        id: `prev${i}`,
        cat,
        who,
        val,
        note,
        date: when,
        created: Date.parse(when + "T10:00:00+06:00") + i * 60000,
        ...(unexpected ? { unexpected: true } : {}),
      };
    })
    .reverse();
  return base;
}
export function roll(b: Budget, date: string): Budget {
  if (b.date.slice(0, 7) === date.slice(0, 7)) return { ...b, date };
  return {
    ...b,
    date,
    version: b.version + 1,
    bills: b.bills.map((x) => ({ ...x, paid: false })),
    rows: [],
    transfers: [],
  };
}
export function totals(b: Budget) {
  const day = +b.date.slice(-2),
    days = daysInMonth(b.date),
    leftDays = days - day + 1;
  const bills = b.bills.reduce((v, r) => v + r.amount, 0),
    reserved = bills + b.savings,
    pool = b.income - reserved;
  const spentBy = new Map<string, number>(),
    daily = Array<number>(day).fill(0);
  let spent = 0;
  for (const r of b.rows) {
    spent += r.val;
    spentBy.set(r.cat, (spentBy.get(r.cat) ?? 0) + r.val);
    const idx = +r.date.slice(-2) - 1;
    if (idx >= 0 && idx < daily.length) daily[idx] += r.val;
  }
  const today = daily[day - 1] ?? 0,
    remaining = pool - spent,
    allowance = Math.max(0, Math.floor((remaining + today) / leftDays));
  const cats = b.categories.map((c) => {
    const used = spentBy.get(c.id) ?? 0,
      left = c.limit - used;
    return {
      ...c,
      used,
      left,
      pct: c.limit ? used / c.limit : used ? 1 : 0,
      cap: Math.max(0, Math.floor(left / leftDays)),
      runsOut: used > 0 ? Math.ceil((c.limit * day) / used) : Infinity,
    };
  });
  const unallocated = pool - cats.reduce((v, c) => v + c.limit, 0);
  return {
    day,
    days,
    leftDays,
    bills,
    reserved,
    pool,
    spent,
    daily,
    today,
    remaining,
    allowance,
    left: allowance - today,
    cats,
    unallocated,
  };
}
export function insights(b: Budget) {
  const t = totals(b);
  const dailyAvg = t.day > 0 ? Math.round(t.spent / t.day) : 0;
  const projectedSpent = t.day > 0 ? Math.round((t.spent / t.day) * t.days) : 0;
  const projectedRemaining = t.pool - projectedSpent;
  const savingsAtRisk =
    b.savings > 0 && projectedRemaining < 0
      ? Math.min(b.savings, -projectedRemaining)
      : 0;

  let unexpectedTotal = 0;
  let unexpectedCount = 0;
  const byMemberMap = new Map<string, { used: number; count: number }>();
  for (const r of b.rows) {
    if (r.unexpected) {
      unexpectedTotal += r.val;
      unexpectedCount++;
    }
    const prev = byMemberMap.get(r.who) ?? { used: 0, count: 0 };
    prev.used += r.val;
    prev.count++;
    byMemberMap.set(r.who, prev);
  }

  const byMember = b.members
    .filter((m) => m.active || byMemberMap.has(m.id))
    .map((m) => {
      const stat = byMemberMap.get(m.id) ?? { used: 0, count: 0 };
      return {
        ...m,
        used: stat.used,
        count: stat.count,
        pct: t.spent > 0 ? stat.used / t.spent : 0,
      };
    })
    .sort((a, c) => c.used - a.used);

  const topExpenses = [...b.rows].sort((a, c) => c.val - a.val).slice(0, 3);

  const upcomingBills = b.bills
    .filter((bill) => !bill.paid && bill.dueDay !== undefined)
    .map((bill) => ({
      ...bill,
      daysUntil: bill.dueDay! - t.day,
    }))
    .filter((bill) => bill.daysUntil <= 5)
    .sort((a, c) => a.daysUntil - c.daysUntil);

  // Best 1-tap auto-rebalance suggestion when any category is over budget.
  const over = t.cats
    .filter((c) => c.left < 0)
    .sort((a, c) => a.left - c.left)[0];
  let rebalance: {
    from: (typeof t.cats)[number];
    to: (typeof t.cats)[number];
    amount: number;
  } | null = null;
  if (over) {
    const need = -over.left;
    const donor = t.cats
      .filter((c) => c.id !== over.id && c.left > 0)
      .sort((a, c) => c.left - a.left)[0];
    if (donor) {
      rebalance = {
        from: donor,
        to: over,
        amount: Math.min(need, donor.left),
      };
    }
  }

  // Learn top frequent expenses from family history for 1-tap quick-log.
  const freqMap = new Map<
    string,
    { note: string; cat: string; val: number; count: number; last: number }
  >();
  for (const r of b.rows) {
    if (!r.note) continue;
    const k = `${r.cat}|${r.note.toLowerCase()}`;
    const existing = freqMap.get(k);
    if (existing) {
      existing.count++;
      if (r.created > existing.last) {
        existing.val = r.val;
        existing.last = r.created;
      }
    } else {
      freqMap.set(k, {
        note: r.note,
        cat: r.cat,
        val: r.val,
        count: 1,
        last: r.created,
      });
    }
  }
  const frequent = [...freqMap.values()]
    .filter((f) => f.count >= 2)
    .sort((a, c) => c.count - a.count || c.last - a.last)
    .slice(0, 3);

  return {
    dailyAvg,
    projectedSpent,
    projectedRemaining,
    savingsAtRisk,
    unexpectedTotal,
    unexpectedCount,
    byMember,
    topExpenses,
    upcomingBills,
    rebalance,
    frequent,
  };
}
export function apply(b: Budget, input: Action, now = Date.now()): Budget {
  const a = operation.parse(input),
    next = structuredClone(b);
  function requireValid(ok: boolean, code = "invalid") {
    if (!ok) throw Error(code);
  }
  switch (a.type) {
    case "reset":
      requireValid(b.demo);
      return { ...initial(b.date, a.demo), version: b.version + 1 };
    case "plan": {
      const { en, bn, income, savings } = a;
      Object.assign(next, { en, bn, income, savings });
      break;
    }
    case "expense": {
      const e = a.entry,
        old = b.rows.find((x) => x.id === e.id);
      requireValid(
        Boolean(old) === a.edit &&
          e.date.startsWith(b.date.slice(0, 7)) &&
          e.date <= b.date,
      );
      requireValid(
        b.members.some(
          (m) => m.id === e.who && (m.active || old?.who === e.who),
        ) && b.categories.some((c) => c.id === e.cat),
      );
      if (
        !a.edit &&
        !a.confirm &&
        b.rows.some(
          (r) =>
            r.val === e.val &&
            r.who === e.who &&
            r.cat === e.cat &&
            r.date === e.date &&
            now >= r.created &&
            now - r.created < 90000,
        )
      )
        throw Error("duplicate");
      next.rows = [
        { ...e, created: old?.created ?? now },
        ...next.rows.filter((r) => r.id !== e.id),
      ].sort((r, t) => t.date.localeCompare(r.date) || t.created - r.created);
      break;
    }
    case "expenses": {
      const seen = new Set(b.rows.map((r) => r.id));
      const added: Expense[] = [];
      for (let i = 0; i < a.entries.length; i++) {
        const e = a.entries[i];
        requireValid(
          !seen.has(e.id) &&
            e.date.startsWith(b.date.slice(0, 7)) &&
            e.date <= b.date &&
            b.members.some((m) => m.id === e.who && m.active) &&
            b.categories.some((c) => c.id === e.cat),
        );
        seen.add(e.id);
        added.push({ ...e, created: now + i });
      }
      next.rows = [...added, ...next.rows].sort(
        (r, t) => t.date.localeCompare(r.date) || t.created - r.created,
      );
      break;
    }
    case "remove":
      requireValid(b.rows.some((x) => x.id === a.id));
      next.rows = next.rows.filter((x) => x.id !== a.id);
      break;
    case "retire": {
      const m = next.members.find((x) => x.id === a.id && x.active);
      if (!m || next.members.filter((x) => x.active).length <= 1)
        throw Error("last");
      m.active = false;
      break;
    }
    case "removeBill":
      requireValid(next.bills.some((x) => x.id === a.id));
      next.bills = next.bills.filter((x) => x.id !== a.id);
      break;
    case "removeCategory": {
      requireValid(next.categories.some((x) => x.id === a.id));
      if (next.categories.length <= 1) throw Error("last");
      if (next.rows.some((r) => r.cat === a.id)) throw Error("in_use");
      next.categories = next.categories.filter((x) => x.id !== a.id);
      break;
    }
    case "member":
    case "category":
    case "bill": {
      const { type, ...data } = a;
      function update<T extends Label & { id: string }>(list: T[], value: T) {
        const i = list.findIndex((x) => x.id === value.id);
        requireValid(
          !list.some(
            (x) =>
              x.id !== value.id &&
              (x.en.toLowerCase() === value.en.toLowerCase() ||
                x.bn === value.bn),
          ),
          "name",
        );
        if (i < 0) {
          requireValid(list.length < 100);
          list.push(value);
        } else list[i] = value;
      }
      if (a.type === "member") update(next.members, { ...data, active: true });
      if (a.type === "category")
        update(next.categories, { ...data, limit: a.limit });
      if (a.type === "bill")
        update(next.bills, {
          ...data,
          amount: a.amount,
          paid: a.paid,
          ...(a.dueDay !== undefined ? { dueDay: a.dueDay } : {}),
        });
      break;
    }
    case "transfer": {
      const from = next.categories.find((x) => x.id === a.from),
        to = next.categories.find((x) => x.id === a.to);
      if (
        !from ||
        !to ||
        to === from ||
        totals(b).cats.find((c) => c.id === a.from)!.left < a.amount ||
        to.limit + a.amount > 100000000
      )
        throw Error("funds");
      from.limit -= a.amount;
      to.limit += a.amount;
      next.transfers.unshift({
        from: a.from,
        to: a.to,
        amount: a.amount,
        date: b.date,
      });
      break;
    }
  }
  next.version++;
  return next;
}

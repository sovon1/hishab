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
const pair = z.object({ en: name, bn: name });
const item = z.object({
  id: key,
  cat: key,
  who: key,
  val: value,
  note: z.string().trim().max(100),
  date: z.iso.date(),
});
export const operation = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("expense"),
    entry: item,
    edit: z.boolean(),
    confirm: z.boolean().optional(),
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
  z.object({
    type: z.literal("bill"),
    id: key,
    ...pair.shape,
    amount: money,
    paid: z.boolean(),
  }),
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
  bills: (Label & { id: string; amount: number; paid: boolean })[];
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
      ["rent", "Rent", "বাসা ভাড়া"],
      ["utilities", "Utilities", "বিল"],
      ["education", "Education", "পড়াশোনা"],
    ].map(([id, en, bn], j) => ({
      id,
      en,
      bn,
      paid: demo && j !== 1,
      amount: demo ? [18000, 4500, 6500][j] : 0,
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
    daily[+r.date.slice(-2) - 1] += r.val;
  }
  const today = daily[day - 1],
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
        update(next.bills, { ...data, amount: a.amount, paid: a.paid });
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

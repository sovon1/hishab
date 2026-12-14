export const digits = (s: string) =>
  s.replace(/[০-৯]/g, (c) => String("০১২৩৪৫৬৭৮৯".indexOf(c)));
const groups: Record<string, string> = {
  grocery:
    "bazar bajar bazaar rice milk grocery groceries supermarket market chal dal dim mach fish beef murgi eggs fruits sobji vegetables alu mangsho tel peyaj ata chini dudh চাল বাজার বাজারে কাঁচাবাজার ডাল ডিম মাছ সবজি দুধ আলু মাংস তেল মুরগি চিনি আটা পেঁয়াজ ফল",
  transport:
    "rickshaw ricksha rikshaw riksha auto car cng bus pathao taxi uber bike petrol fuel train fare bhara রিকশা রিকশায় রিক্সা সিএনজি বাস ট্রেন পেট্রোল অটো ভাড়া যাতায়াত",
  dining:
    "coffee cha tea lunch breakfast restaurant dine dining dinner snacks snack nasta fuchka singara biryani pizza burger café foodpanda চা নাস্তা কফি সিঙ্গারা বিরিয়ানি ফুচকা খাবার",
  health:
    "health oshudh osudh napa doctor hospital medical medicine pharmacy tablet paracetamol dentist clinic medication test ওষুধ ঔষধ ডাক্তার চিকিৎসা হাসপাতাল ফার্মেসি নাপা",
  other:
    "bill recharge gas electricity wifi data books tuition rent school dress clothing soap detergent hair shampoo সাবান খাতা রিচার্জ বিল বিদ্যুৎ বাসা গ্যাস ইন্টারনেট বই স্কুল জামা",
};
const words: Record<string, number> = {
  দশ: 10,
  বিশ: 20,
  ত্রিশ: 30,
  চল্লিশ: 40,
  পঞ্চাশ: 50,
  ষাট: 60,
  সত্তর: 70,
  আশি: 80,
  নব্বই: 90,
  একশো: 100,
  একশ: 100,
  দেড়শ: 150,
  দুইশো: 200,
  তিনশো: 300,
  চারশো: 400,
  পাঁচশো: 500,
  হাজার: 1000,
  forty: 40,
  fifty: 50,
  sixty: 60,
};
export function parse(input: string) {
  const cleaned = digits(input.normalize("NFC"))
    .replace(/৳|টাকা|\b(?:tk|taka)\b/gi, " ")
    .trim();
  const text = cleaned
    .split(/\s+/)
    .map((t) => (Object.hasOwn(words, t) ? String(words[t]) : t))
    .join(" ");
  const expr = text.match(/\d+(?:\s*[+-]\s*\d+)*/g);
  const note = expr ? text.replace(expr[0], "").trim() : text;
  const tokens = note.toLowerCase().split(/[\s,;:]+/);
  const cat = Object.keys(groups).find((k) =>
    groups[k]
      .normalize("NFC")
      .split(" ")
      .some((w) => tokens.includes(w)),
  );
  if (
    !expr ||
    expr.length !== 1 ||
    /[0-9.+−\-]/.test(note) ||
    note.length > 100
  )
    return { val: 0, note, cat };
  const values = expr[0]
    .replace(/\s/g, "")
    .match(/[+-]?\d+/g)!
    .map(Number);
  const val = values.reduce((a, n) => a + n, 0);
  return {
    note,
    cat,
    val:
      values.every(Number.isSafeInteger) &&
      Number.isSafeInteger(val) &&
      val > 0 &&
      val <= 50000000
        ? val
        : 0,
  };
}

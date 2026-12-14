import {
  initial,
  roll,
  apply,
  dayInDhaka,
  type Action,
  type Budget,
} from "./budget";
export const storageKey = "daybreak-v1";
export async function request(
  native: boolean,
  b?: Budget,
  action?: Action,
): Promise<Budget> {
  if (native) {
    const day = dayInDhaka();
    const stored = localStorage.getItem(storageKey);
    const current = stored ? (JSON.parse(stored) as Budget) : initial(day);
    if (current.date.slice(0, 7) !== day.slice(0, 7))
      localStorage.setItem(
        storageKey + current.date.slice(0, 7),
        JSON.stringify(current),
      );
    if (action && (current.version !== b?.version || day !== b.date))
      throw Error("stale");
    const data = action ? apply(current, action) : roll(current, day);
    localStorage.setItem(storageKey, JSON.stringify(data));
    return data;
  }
  const r = await fetch("/api/household", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(
      action
        ? { version: b!.version, date: b!.date, action }
        : { type: "open" },
    ),
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error);
  return data;
}
export function download(data: string[][], month: string) {
  const csv =
    "\ufeff" +
    data
      .map((row) =>
        row
          .map(
            (s) =>
              '"' +
              (/^[\s]*[=+\-@]/.test(s) ? "'" : "") +
              s.replaceAll('"', '""') +
              '"',
          )
          .join(","),
      )
      .join("\r\n");
  const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    ),
    a = document.createElement("a");
  a.href = url;
  a.download = "Daybreak-" + month + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

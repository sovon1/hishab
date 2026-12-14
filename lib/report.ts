import { type Budget, insights, totals } from "./budget";

const esc = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

export function exportPdfReport(b: Budget, bn: boolean): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  const L = (en: string, bnText: string) => (bn ? bnText : en);
  const loc = bn ? "bn-BD" : "en-IN";
  const num = (n: number) => Math.round(n).toLocaleString(loc);
  const money = (n: number) => (n < 0 ? "−" : "") + "৳" + num(Math.abs(n));
  const title = (item: { en: string; bn: string }) => (bn ? item.bn : item.en);

  const t = totals(b);
  const ins = insights(b);
  const ym = b.date.slice(0, 7);
  const monthLabel = new Date(b.date + "T00:00:00Z").toLocaleDateString(
    bn ? "bn-BD" : "en-GB",
    { month: "long", year: "numeric", timeZone: "UTC" },
  );
  const shortMonth = new Date(b.date + "T00:00:00Z").toLocaleDateString(
    bn ? "bn-BD" : "en-GB",
    { month: "short", timeZone: "UTC" },
  );
  const generatedOn = new Date().toLocaleDateString(bn ? "bn-BD" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  const planned = Math.round((t.pool * t.day) / t.days);
  const paceDiff = planned - t.spent;
  const spentPct = t.pool > 0 ? Math.round((t.spent / t.pool) * 100) : 0;

  // Build crisp vector SVG trajectory chart
  const top = Math.max(t.pool, t.spent, 1);
  const W = 640;
  const H = 148;
  const padY = 16;
  const baseY = H - 10;
  const plotH = baseY - padY;
  const xOf = (d: number) => Math.round((d / t.days) * W);
  const yOf = (v: number) => Math.round(baseY - (v / top) * plotH);
  let cum = 0;
  const linePath =
    `M0 ${baseY}` +
    t.daily.map((n, i) => ` L${xOf(i + 1)} ${yOf((cum += n))}`).join("");
  const endX = xOf(t.day);
  const endY = yOf(t.spent);
  const planEndY = yOf(t.pool);
  const accentColor = paceDiff < 0 ? "#c23b2b" : "#0b6e5c";

  const catMap = new Map(b.categories.map((c) => [c.id, c]));
  const memMap = new Map(b.members.map((m) => [m.id, m]));

  const catRowsHtml = t.cats
    .map((c) => {
      const pct = c.limit > 0 ? Math.round((c.used / c.limit) * 100) : c.used > 0 ? 100 : 0;
      const barW = Math.min(100, Math.max(0, pct));
      const tone = c.left < 0 ? "#c23b2b" : pct >= 80 ? "#c97a16" : "#0b6e5c";
      const statusText =
        c.left < 0
          ? L(`Over by ${money(-c.left)}`, `${money(-c.left)} বেশি`)
          : L(`${money(c.left)} left`, `${money(c.left)} বাকি`);
      return `
        <div class="cat-row">
          <div class="row-top">
            <span class="cat-name">${esc(title(c))}</span>
            <span class="cat-nums"><strong>${esc(money(c.used))}</strong> / ${esc(money(c.limit))}</span>
          </div>
          <div class="track"><span class="fill" style="width:${barW}%;background:${tone}"></span></div>
          <div class="row-sub">
            <span>${esc(num(pct))}%</span>
            <span style="color:${c.left < 0 ? "#c23b2b" : "#516460"}">${esc(statusText)}</span>
          </div>
        </div>`;
    })
    .join("");

  const memberRowsHtml = ins.byMember
    .filter((m) => m.used > 0)
    .map((m) => {
      const pct = Math.round(m.pct * 100);
      return `
        <div class="mem-row">
          <div class="row-top">
            <span>${esc(title(m))} <em class="muted">(${esc(num(m.count))})</em></span>
            <span><strong>${esc(money(m.used))}</strong> · ${esc(num(pct))}%</span>
          </div>
          <div class="track thin"><span class="fill" style="width:${Math.min(100, pct)}%;background:#0b6e5c"></span></div>
        </div>`;
    })
    .join("");

  const paidBillsCount = b.bills.filter((r) => r.paid).length;
  const billsRowsHtml = b.bills
    .map(
      (r) => `
      <div class="bill-row">
        <span>${esc(title(r))}${r.dueDay ? ` <em class="muted">· ${esc(L("Due " + num(r.dueDay), num(r.dueDay) + " তারিখ"))}</em>` : ""}</span>
        <span class="bill-right">
          <span class="pill ${r.paid ? "paid" : "unpaid"}">${esc(r.paid ? L("Paid", "পরিশোধিত") : L("Unpaid", "বাকি"))}</span>
          <strong>${esc(money(r.amount))}</strong>
        </span>
      </div>`,
    )
    .join("");

  const ledgerRowsHtml = b.rows
    .map((r, i) => {
      const cat = catMap.get(r.cat);
      const mem = memMap.get(r.who);
      const dayStr = new Date(r.date + "T00:00:00Z").toLocaleDateString(
        bn ? "bn-BD" : "en-GB",
        { day: "numeric", month: "short", timeZone: "UTC" },
      );
      return `
        <tr>
          <td class="num muted">${esc(num(i + 1))}</td>
          <td>${esc(dayStr)}</td>
          <td>
            <span class="desc">${esc(r.note || (cat ? title(cat) : L("Expense", "খরচ")))}</span>
            ${r.unexpected ? `<span class="tag-em">${esc(L("Emergency", "জরুরি"))}</span>` : ""}
          </td>
          <td>${esc(cat ? title(cat) : "—")}</td>
          <td>${esc(mem ? title(mem) : "—")}</td>
          <td class="num"><strong>${esc(money(r.val))}</strong></td>
        </tr>`;
    })
    .join("");

  const html = `<!doctype html>
<html lang="${bn ? "bn" : "en"}">
<head>
<meta charset="utf-8" />
<title>Hishab-Report-${esc(ym)}</title>
<style>
  @page { size: A4; margin: 13mm 14mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  html, body {
    margin: 0; padding: 0;
    font-family: "Plus Jakarta Sans", "Hind Siliguri", "Noto Sans Bengali", "Nirmala UI", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    color: #0f2421; background: #ffffff; font-size: 11.5px; line-height: 1.45;
  }
  .page { max-width: 780px; margin: 0 auto; }
  .header {
    display: flex; justify-content: space-between; align-items: flex-start; gap: 16px;
    padding: 18px 20px; border-radius: 14px;
    background: linear-gradient(135deg, #0b3d35 0%, #0e5a4d 100%);
    color: #ffffff; margin-bottom: 14px;
  }
  .brand { display: flex; align-items: center; gap: 11px; }
  .brand-mark {
    width: 38px; height: 38px; border-radius: 10px;
    background: rgba(255,255,255,0.14);
    display: flex; align-items: center; justify-content: center; flex-shrink: 0;
  }
  .brand-sub { font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.78; font-weight: 600; }
  .brand h1 { margin: 1px 0 0; font-size: 20px; font-weight: 700; letter-spacing: -0.02em; }
  .head-meta { text-align: right; }
  .head-month { font-size: 15px; font-weight: 700; }
  .head-date { font-size: 10.5px; opacity: 0.8; margin-top: 2px; }
  .pace-badge {
    display: inline-block; margin-top: 7px; padding: 3px 9px; border-radius: 999px;
    font-size: 10.5px; font-weight: 600;
    background: ${paceDiff < 0 ? "rgba(255,138,128,0.22)" : "rgba(167,243,208,0.2)"};
    color: ${paceDiff < 0 ? "#ffd6d2" : "#c7f9e5"};
    border: 1px solid ${paceDiff < 0 ? "rgba(255,168,160,0.4)" : "rgba(167,243,208,0.35)"};
  }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 14px; }
  .kpi {
    background: #f5faf8; border: 1px solid #d9eae4; border-radius: 11px;
    padding: 11px 12px;
  }
  .kpi.highlight { background: #ecf7f3; border-color: #b7ded2; }
  .kpi-label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.04em; color: #4d6661; font-weight: 600; }
  .kpi-val { font-size: 17px; font-weight: 700; color: #0b2c27; margin-top: 3px; font-variant-numeric: tabular-nums; }
  .kpi-val.danger { color: #c23b2b; }
  .kpi-sub { font-size: 10px; color: #58706b; margin-top: 2px; }
  .card {
    background: #ffffff; border: 1px solid #dfece7; border-radius: 12px;
    padding: 13px 15px; margin-bottom: 13px; break-inside: avoid;
  }
  .card-title {
    display: flex; justify-content: space-between; align-items: baseline;
    margin: 0 0 10px; font-size: 12.5px; font-weight: 700; color: #0d322c;
  }
  .card-title small { font-weight: 500; font-size: 10.5px; color: #5b716c; }
  .chart-svg { width: 100%; height: auto; display: block; }
  .ticks {
    display: flex; justify-content: space-between; font-size: 10px; color: #5b716c;
    margin-top: 4px;
  }
  .grid2 { display: grid; grid-template-columns: 1.12fr 0.88fr; gap: 12px; margin-bottom: 13px; }
  .grid2 .card { margin-bottom: 0; }
  .cat-row { margin-bottom: 9px; }
  .cat-row:last-child { margin-bottom: 0; }
  .mem-row { margin-bottom: 8px; }
  .mem-row:last-child { margin-bottom: 0; }
  .row-top { display: flex; justify-content: space-between; gap: 8px; font-size: 11px; margin-bottom: 3px; font-variant-numeric: tabular-nums; }
  .cat-name { font-weight: 600; color: #102a26; }
  .row-sub { display: flex; justify-content: space-between; font-size: 9.8px; color: #5b716c; margin-top: 2px; }
  .track { height: 7px; border-radius: 99px; background: #e8f1ee; overflow: hidden; }
  .track.thin { height: 5px; }
  .fill { display: block; height: 100%; border-radius: 99px; }
  .bill-row {
    display: flex; justify-content: space-between; align-items: center; gap: 8px;
    padding: 5px 0; border-bottom: 1px dashed #e5efec; font-size: 11px; font-variant-numeric: tabular-nums;
  }
  .bill-row:last-child { border-bottom: none; }
  .bill-right { display: flex; align-items: center; gap: 7px; }
  .pill { font-size: 9.5px; font-weight: 600; padding: 1.5px 6px; border-radius: 99px; }
  .pill.paid { background: #e2f6ee; color: #0c6b53; }
  .pill.unpaid { background: #fef3dc; color: #9a5b0c; }
  .callout {
    margin-top: 10px; padding: 8px 10px; border-radius: 9px;
    background: #f6faf8; border: 1px solid #dfece7; font-size: 10.5px; color: #36504b;
  }
  .callout.warn { background: #fff5f4; border-color: #f4d0cc; color: #9b2c20; }
  .divider { height: 1px; background: #e8f1ee; margin: 11px 0; }
  .muted { color: #5e746f; font-style: normal; }
  table { width: 100%; border-collapse: collapse; font-size: 10.8px; font-variant-numeric: tabular-nums; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  th {
    text-align: left; font-size: 9.8px; text-transform: uppercase; letter-spacing: 0.04em;
    color: #506762; padding: 7px 8px; border-bottom: 1.5px solid #cfe2dc; background: #f5faf8;
  }
  td { padding: 6.5px 8px; border-bottom: 1px solid #ebf2ef; vertical-align: middle; }
  tbody tr:nth-child(even) { background: #fafdfc; }
  tfoot td {
    font-weight: 700; font-size: 11.5px; background: #edf6f3;
    border-top: 1.5px solid #bfd8d0; border-bottom: none; padding: 8px;
  }
  .num { text-align: right; white-space: nowrap; }
  .desc { font-weight: 500; color: #102a26; }
  .tag-em {
    display: inline-block; margin-left: 5px; padding: 1px 5px; border-radius: 99px;
    font-size: 9px; font-weight: 600; background: #fdecea; color: #b93122;
  }
  .ledger-card {
    background: #ffffff; border: 1px solid #dfece7; border-radius: 12px;
    padding: 13px 15px; margin-bottom: 12px;
  }
  .footer {
    display: flex; justify-content: space-between; align-items: center;
    font-size: 9.8px; color: #677d78; padding-top: 8px; border-top: 1px solid #e3efeb;
  }
</style>
</head>
<body>
<div class="page">
  <header class="header">
    <div class="brand">
      <div class="brand-mark">
        <svg width="24" height="24" viewBox="0 0 26 26" fill="none">
          <path fill="#ffffff" d="M13 3C7.2 10 7.2 12.8 6.4 16.2Q10 14.5 13 16.2ZM14.8 6.5L20 15.4L14.8 16.2ZM3.5 17.6Q13 20.4 22.5 16.8L19.2 21.2H6.8Z"/>
        </svg>
      </div>
      <div>
        <div class="brand-sub">${esc(L("Hishab · Family Budget Report", "হিসাব · পারিবারিক বাজেট রিপোর্ট"))}</div>
        <h1>${esc(title(b))}</h1>
      </div>
    </div>
    <div class="head-meta">
      <div class="head-month">${esc(monthLabel)}</div>
      <div class="head-date">${esc(L(`Generated ${generatedOn} · BDT (৳)`, `তৈরি ${generatedOn} · টাকা (৳)`))}</div>
      <div class="pace-badge">${esc(
        paceDiff < 0
          ? L(`${money(-paceDiff)} over pace`, `পরিকল্পনার চেয়ে ${money(-paceDiff)} বেশি`)
          : L(`${money(paceDiff)} under pace`, `পরিকল্পনার চেয়ে ${money(paceDiff)} কম`),
      )}</div>
    </div>
  </header>

  <section class="kpis">
    <div class="kpi">
      <div class="kpi-label">${esc(L("Monthly income", "মাসিক আয়"))}</div>
      <div class="kpi-val">${esc(money(b.income))}</div>
      <div class="kpi-sub">${esc(L(`Spending pool ${money(t.pool)}`, `খরচের বাজেট ${money(t.pool)}`))}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">${esc(L("Bills & savings", "বিল ও সঞ্চয়"))}</div>
      <div class="kpi-val">${esc(money(t.reserved))}</div>
      <div class="kpi-sub">${esc(L(`${paidBillsCount}/${b.bills.length} bills paid · Save ${money(b.savings)}`, `${num(paidBillsCount)}/${num(b.bills.length)} বিল পরিশোধ · সঞ্চয় ${money(b.savings)}`))}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">${esc(L("Total spent", "মোট খরচ"))}</div>
      <div class="kpi-val">${esc(money(t.spent))}</div>
      <div class="kpi-sub">${esc(L(`${num(spentPct)}% of budget · ${money(ins.dailyAvg)}/day`, `বাজেটের ${num(spentPct)}% · দৈনিক ${money(ins.dailyAvg)}`))}</div>
    </div>
    <div class="kpi highlight">
      <div class="kpi-label">${esc(L("Remaining", "বাকি আছে"))}</div>
      <div class="kpi-val ${t.remaining < 0 ? "danger" : ""}">${esc(money(t.remaining))}</div>
      <div class="kpi-sub">${esc(
        ins.projectedRemaining < 0
          ? L(`Projected ${money(-ins.projectedRemaining)} over`, `মাস শেষে ${money(-ins.projectedRemaining)} ঘাটতি`)
          : L(`Projected ${money(ins.projectedRemaining)} left`, `মাস শেষে ${money(ins.projectedRemaining)} থাকবে`),
      )}</div>
    </div>
  </section>

  <section class="card">
    <div class="card-title">
      <span>${esc(L("Spending trajectory vs plan", "মাসিক খরচের গতিপথ বনাম পরিকল্পনা"))}</span>
      <small>${esc(L(`Daily safe allowance: ${money(t.allowance)}/day`, `দৈনিক নিরাপদ বরাদ্দ: ${money(t.allowance)}`))} · ${esc(L(`${num(t.leftDays)} days left`, `${num(t.leftDays)} দিন বাকি`))}</small>
    </div>
    <svg class="chart-svg" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${accentColor}" stop-opacity="0.2"/>
          <stop offset="100%" stop-color="${accentColor}" stop-opacity="0.01"/>
        </linearGradient>
      </defs>
      <path stroke="#e2eeea" stroke-dasharray="3 4" d="M0 ${padY}H${W}M0 ${Math.round(padY + plotH / 3)}H${W}M0 ${Math.round(padY + (plotH * 2) / 3)}H${W}M0 ${baseY}H${W}"/>
      <path stroke="#8aa19b" stroke-dasharray="6 5" stroke-width="1.6" fill="none" d="M0 ${baseY} L${W} ${planEndY}"/>
      <path d="${linePath} V${baseY} Z" fill="url(#areaGrad)"/>
      <path d="${linePath}" stroke="${accentColor}" stroke-width="3" fill="none" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${endX}" cy="${endY}" r="7" fill="${accentColor}" opacity="0.2"/>
      <circle cx="${endX}" cy="${endY}" r="4" fill="${accentColor}" stroke="#ffffff" stroke-width="2"/>
    </svg>
    <div class="ticks">
      <span>1 ${esc(shortMonth)}</span>
      <span>${esc(L(`Day ${num(t.day)} · ${money(t.spent)} spent`, `দিন ${num(t.day)} · ${money(t.spent)} খরচ`))}</span>
      <span>${esc(num(t.days))} ${esc(shortMonth)} · ${esc(L(`Plan ${money(t.pool)}`, `পরিকল্পনা ${money(t.pool)}`))}</span>
    </div>
  </section>

  <section class="grid2">
    <div class="card">
      <div class="card-title">
        <span>${esc(L("Category budgets", "খাতভিত্তিক বাজেট"))}</span>
        <small>${esc(num(t.cats.length))} ${esc(L("categories", "টি খাত"))}</small>
      </div>
      ${catRowsHtml}
    </div>
    <div class="card">
      <div class="card-title">
        <span>${esc(L("By family member", "সদস্য অনুযায়ী খরচ"))}</span>
        <small>${esc(num(b.rows.length))} ${esc(L("entries", "টি খরচ"))}</small>
      </div>
      ${memberRowsHtml || `<p class="muted">${esc(L("No expenses recorded yet.", "এখনো কোনো খরচ নেই।"))}</p>`}
      <div class="divider"></div>
      <div class="card-title" style="margin-bottom:6px">
        <span>${esc(L("Fixed bills & savings", "নির্দিষ্ট বিল ও সঞ্চয়"))}</span>
        <small>${esc(money(t.bills))}</small>
      </div>
      ${billsRowsHtml || `<p class="muted">${esc(L("No fixed bills.", "কোনো নির্দিষ্ট বিল নেই।"))}</p>`}
      ${
        b.savings > 0
          ? `<div class="callout ${ins.savingsAtRisk > 0 ? "warn" : ""}">
              <strong>${esc(L("Savings goal:", "সঞ্চয়ের লক্ষ্য:"))}</strong> ${esc(money(b.savings))} — ${esc(
                ins.savingsAtRisk > 0
                  ? L(`${money(ins.savingsAtRisk)} at risk at current pace.`, `বর্তমান হারে ${money(ins.savingsAtRisk)} ঝুঁকিতে আছে।`)
                  : L("On track for this month.", "এ মাসে ঠিক পথে আছে।"),
              )}
            </div>`
          : ""
      }
      ${
        ins.unexpectedTotal > 0
          ? `<div class="callout warn" style="margin-top:7px">
              <strong>${esc(L("Unexpected / emergency:", "অপ্রত্যাশিত / জরুরি:"))}</strong> ${esc(money(ins.unexpectedTotal))} (${esc(num(ins.unexpectedCount))} ${esc(L("items", "টি"))})
            </div>`
          : ""
      }
    </div>
  </section>

  <section class="ledger-card">
    <div class="card-title">
      <span>${esc(L("Itemized expense ledger", "খরচের বিস্তারিত তালিকা"))}</span>
      <small>${esc(num(b.rows.length))} ${esc(L("transactions", "টি লেনদেন"))} · ${esc(money(t.spent))}</small>
    </div>
    ${
      b.rows.length
        ? `<table>
            <thead>
              <tr>
                <th class="num">#</th>
                <th>${esc(L("Date", "তারিখ"))}</th>
                <th>${esc(L("Purchase", "বিবরণ"))}</th>
                <th>${esc(L("Category", "খাত"))}</th>
                <th>${esc(L("Member", "সদস্য"))}</th>
                <th class="num">${esc(L("Amount", "টাকা"))}</th>
              </tr>
            </thead>
            <tbody>${ledgerRowsHtml}</tbody>
            <tfoot>
              <tr>
                <td colspan="5">${esc(L("Total monthly expenses", "মোট মাসিক খরচ"))}</td>
                <td class="num">${esc(money(t.spent))}</td>
              </tr>
            </tfoot>
          </table>`
        : `<p class="muted">${esc(L("No expenses logged for this month.", "এ মাসে কোনো খরচ লেখা হয়নি।"))}</p>`
    }
  </section>

  <footer class="footer">
    <span>${esc(L("Hishab · Family Budget Planner", "হিসাব · পারিবারিক বাজেট প্ল্যানার"))}</span>
    <span>family-hishab.vercel.app · ${esc(ym)}</span>
  </footer>
</div>
</body>
</html>`;

  const prevTitle = document.title;
  const reportTitle = `Hishab-Report-${ym}`;
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.position = "fixed";
  frame.style.right = "0";
  frame.style.bottom = "0";
  frame.style.width = "0";
  frame.style.height = "0";
  frame.style.border = "0";
  document.body.appendChild(frame);

  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) {
    frame.remove();
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  const cleanup = () => {
    document.title = prevTitle;
    setTimeout(() => frame.remove(), 400);
  };

  setTimeout(() => {
    document.title = reportTitle;
    win.addEventListener("afterprint", cleanup, { once: true });
    win.focus();
    win.print();
    // Safety cleanup in case afterprint doesn't fire on some browsers.
    setTimeout(cleanup, 60000);
  }, 120);
}

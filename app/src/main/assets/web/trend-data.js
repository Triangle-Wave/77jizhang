'use strict';

function buildTrendView(period, direction, rows, now) {
 const [year, monthNumber] = period.split('-').map(Number);
 const daysInMonth = new Date(year, monthNumber, 0).getDate();
 const current = localMonth(now.getTime());
 const elapsed = period < current ? daysInMonth : period === current ? now.getDate() : 0;
 const amounts = new Map();
 let cutoff = elapsed;
 for (const row of rows) {
  if (row.direction !== direction.toUpperCase()) continue;
  cutoff = Math.max(cutoff, row.day);
  amounts.set(row.day, row);
 }
 let cumulativeCents = 0, peakCents = 0;
 const days = Array.from({ length: cutoff }, (_, index) => {
  const day = index + 1, selectable = day <= elapsed || amounts.has(day);
  // A future hole is unknown, unlike a past day with no posted transactions.
  if (!selectable) return { day, selectable, amountCents: null, cumulativeCents: null };
  const row = amounts.get(day);
  const amountCents = row ? row.amount : 0;
  cumulativeCents += amountCents;
  peakCents = Math.max(peakCents, amountCents);
  return { day, selectable, posted: Boolean(row), amountCents, count: row ? row.count : 0, cumulativeCents };
 });
 return { month: period, direction, elapsed, cutoff, daysInMonth, peakCents, days };
}

function trendWeekDay(view, week) {
 const start = week * 7 - 6;
 let last = 0;
 for (let day = Math.min(view.cutoff, start + 6); day >= start; day--) {
  const row = view.days[day - 1];
  if (row.posted) return day;
  if (!last && row.selectable) last = day;
 }
 return last;
}

function makeTrendView() {
 if (statsSnapshotError) throw new Error(statsSnapshotError);
 if (ledgerView?.summary?.month !== month || !Array.isArray(ledgerDays())) {
  throw new Error('未读取到本月账本');
 }
 return buildTrendView(month, filter, ledgerDays(), new Date());
}

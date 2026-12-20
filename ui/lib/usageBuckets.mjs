const counts = { hour: 48, day: 30, week: 12, month: 12 };
const pad = (value) => String(value).padStart(2, "0");

function periodKey(date, interval) {
  const year = date.getUTCFullYear();
  const month = pad(date.getUTCMonth() + 1);
  const day = pad(date.getUTCDate());
  if (interval === "hour") return `${year}-${month}-${day} ${pad(date.getUTCHours())}:00`;
  if (interval === "day") return `${year}-${month}-${day}`;
  if (interval === "month") return `${year}-${month}`;
  const thursday = new Date(date);
  thursday.setUTCDate(thursday.getUTCDate() + 3);
  const isoYear = thursday.getUTCFullYear();
  const first = new Date(Date.UTC(isoYear, 0, 1));
  const week = Math.ceil(((thursday - first) / 86400000 + 1) / 7);
  return `${isoYear}-W${pad(week)}`;
}

export function usageWindow(interval, now = new Date()) {
  const current = new Date(now);
  current.setUTCMinutes(0, 0, 0);
  if (interval !== "hour") current.setUTCHours(0);
  if (interval === "week") current.setUTCDate(current.getUTCDate() - (current.getUTCDay() + 6) % 7);
  if (interval === "month") current.setUTCDate(1);
  const buckets = [];
  for (let offset = counts[interval] - 1; offset >= 0; offset--) {
    const date = new Date(current);
    if (interval === "hour") date.setUTCHours(date.getUTCHours() - offset);
    if (interval === "day") date.setUTCDate(date.getUTCDate() - offset);
    if (interval === "week") date.setUTCDate(date.getUTCDate() - offset * 7);
    if (interval === "month") date.setUTCMonth(date.getUTCMonth() - offset);
    buckets.push({ period: periodKey(date, interval), timestamp: date.toISOString() });
  }
  return { start: new Date(buckets[0].timestamp), buckets };
}

export function fillUsageBuckets(buckets, groups) {
  const byPeriod = new Map(groups.map((item) => [item._id, item]));
  return buckets.map((bucket) => {
    const row = byPeriod.get(bucket.period);
    if (!row) return { ...bucket, inputTokens: 0, outputTokens: 0, reported: 0, requests: 0 };
    return { ...bucket, inputTokens: row.reported ? row.inputTokens : null,
      outputTokens: row.reported ? row.outputTokens : null, reported: row.reported, requests: row.requests };
  });
}

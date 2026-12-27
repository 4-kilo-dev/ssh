const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const DAY_MS = 24 * 3600 * 1000;
const WEEK_MS = 7 * DAY_MS;

export interface BookingTrendBucket {
  key: string;
  label: string;
  fullLabel: string;
  bookingCount: number;
  confirmedCount: number;
  confirmedValueEtb: number;
}

export interface YearTrendSeries {
  year: number;
  totalBookings: number;
  confirmedCount: number;
  confirmedValueEtb: number;
  monthly: BookingTrendBucket[];
  weekly: BookingTrendBucket[];
}

export interface BookingTrendData {
  monthly: BookingTrendBucket[];
  weekly: BookingTrendBucket[];
  availableYears?: number[];
  yearly?: BookingTrendBucket[];
  allYearsMonthly?: BookingTrendBucket[];
  byYear?: Record<string, YearTrendSeries>;
}

export interface BuildBookingTrendOptions {
  includeValue?: boolean;
}

function makeEmptyBucket(key: string, label: string, fullLabel: string): BookingTrendBucket {
  return {
    key,
    label,
    fullLabel,
    bookingCount: 0,
    confirmedCount: 0,
    confirmedValueEtb: 0,
  };
}

function addRowToBucket(
  bucket: BookingTrendBucket,
  isConfirmed: boolean,
  value: number
) {
  bucket.bookingCount += 1;
  if (isConfirmed) {
    bucket.confirmedCount += 1;
    bucket.confirmedValueEtb += value;
  }
}

export function buildBookingTrend(
  rows: Array<{ status: string; subtotalEtb: number; createdAt: Date | string }>,
  now = new Date(),
  options?: BuildBookingTrendOptions
): BookingTrendData {
  const includeValue = options?.includeValue !== false;
  const nowYear = now.getUTCFullYear();
  const nowMonth = now.getUTCMonth();

  // Rolling 6 months (backwards-compatible)
  const monthly: BookingTrendBucket[] = [];
  const rollingMonthIndex = new Map<string, BookingTrendBucket>();
  for (let offset = 5; offset >= 0; offset -= 1) {
    const dt = new Date(Date.UTC(nowYear, nowMonth - offset, 1));
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth();
    const key = `${y}-${String(m + 1).padStart(2, "0")}`;
    const bucket = makeEmptyBucket(key, SHORT_MONTHS[m], `${LONG_MONTHS[m]} ${y}`);
    monthly.push(bucket);
    rollingMonthIndex.set(key, bucket);
  }

  // Rolling 12 weeks (backwards-compatible)
  const endOfTodayUtc = Date.UTC(nowYear, nowMonth, now.getUTCDate()) + DAY_MS;
  const weeklyStartMs = endOfTodayUtc - 12 * WEEK_MS;
  const weekly: BookingTrendBucket[] = [];
  for (let i = 0; i < 12; i += 1) {
    const startDt = new Date(weeklyStartMs + i * WEEK_MS);
    const endDt = new Date(weeklyStartMs + (i + 1) * WEEK_MS - DAY_MS);
    const startLabel = `${SHORT_MONTHS[startDt.getUTCMonth()]} ${startDt.getUTCDate()}`;
    const endLabel = `${SHORT_MONTHS[endDt.getUTCMonth()]} ${endDt.getUTCDate()}`;
    weekly.push(
      makeEmptyBucket(
        `${startDt.getUTCFullYear()}-${String(startDt.getUTCMonth() + 1).padStart(2, "0")}-${String(
          startDt.getUTCDate()
        ).padStart(2, "0")}`,
        startLabel,
        `${startLabel} – ${endLabel}`
      )
    );
  }

  // Parse valid rows once and determine minYear
  const parsedRows: Array<{
    created: Date;
    ts: number;
    y: number;
    m: number;
    d: number;
    isConfirmed: boolean;
    value: number;
  }> = [];

  let minYear = Infinity;
  for (const row of rows) {
    const created = row.createdAt instanceof Date ? row.createdAt : new Date(row.createdAt);
    const ts = created.getTime();
    if (Number.isNaN(ts)) continue;
    const y = created.getUTCFullYear();
    const m = created.getUTCMonth();
    const d = created.getUTCDate();
    if (y < minYear) minYear = y;
    const isConfirmed = row.status === "confirmed";
    const value = includeValue && isConfirmed ? row.subtotalEtb : 0;
    parsedRows.push({ created, ts, y, m, d, isConfirmed, value });
  }

  if (parsedRows.length === 0 || !Number.isFinite(minYear)) {
    return {
      monthly,
      weekly,
      availableYears: [],
      yearly: [],
      allYearsMonthly: [],
      byYear: {},
    };
  }

  const startYear = Math.min(minYear, nowYear);
  const availableYears: number[] = [];
  const yearly: BookingTrendBucket[] = [];
  const yearBucketMap = new Map<number, BookingTrendBucket>();
  const allYearsMonthly: BookingTrendBucket[] = [];
  const allMonthlyMap = new Map<string, BookingTrendBucket>();
  const byYear: Record<string, YearTrendSeries> = {};

  for (let y = startYear; y <= nowYear; y += 1) {
    const yBucket = makeEmptyBucket(String(y), String(y), `${y} Full Year`);
    yearly.push(yBucket);
    yearBucketMap.set(y, yBucket);

    const lastMonth = y === nowYear ? nowMonth : 11;
    const yMonthly: BookingTrendBucket[] = [];
    const shortYear = String(y).slice(-2);
    for (let m = 0; m <= lastMonth; m += 1) {
      const mKey = `${y}-${String(m + 1).padStart(2, "0")}`;
      const yMBucket = makeEmptyBucket(mKey, SHORT_MONTHS[m], `${LONG_MONTHS[m]} ${y}`);
      yMonthly.push(yMBucket);

      const allMBucket = makeEmptyBucket(
        mKey,
        `${SHORT_MONTHS[m]} '${shortYear}`,
        `${LONG_MONTHS[m]} ${y}`
      );
      allYearsMonthly.push(allMBucket);
      allMonthlyMap.set(mKey, allMBucket);
    }

    const jan1Ms = Date.UTC(y, 0, 1);
    const dec31Dt = new Date(Date.UTC(y, 11, 31));
    const maxWeekIdx =
      y === nowYear
        ? Math.min(51, Math.max(0, Math.floor((Date.UTC(nowYear, nowMonth, now.getUTCDate()) - jan1Ms) / WEEK_MS)))
        : 51;
    const yWeekly: BookingTrendBucket[] = [];
    for (let w = 0; w <= maxWeekIdx; w += 1) {
      const startDt = new Date(jan1Ms + w * WEEK_MS);
      const endDt = w === 51 ? dec31Dt : new Date(jan1Ms + w * WEEK_MS + 6 * DAY_MS);
      const startLabel = `${SHORT_MONTHS[startDt.getUTCMonth()]} ${startDt.getUTCDate()}`;
      const endLabel = `${SHORT_MONTHS[endDt.getUTCMonth()]} ${endDt.getUTCDate()}`;
      const wNum = w + 1;
      yWeekly.push(
        makeEmptyBucket(
          `${y}-W${String(wNum).padStart(2, "0")}`,
          `W${wNum}`,
          `W${wNum} · ${startLabel} – ${endLabel}, ${y}`
        )
      );
    }

    byYear[String(y)] = {
      year: y,
      totalBookings: 0,
      confirmedCount: 0,
      confirmedValueEtb: 0,
      monthly: yMonthly,
      weekly: yWeekly,
    };
  }

  for (let y = nowYear; y >= startYear; y -= 1) {
    availableYears.push(y);
  }

  // Single-pass accumulation across all series
  for (const row of parsedRows) {
    const monthKey = `${row.y}-${String(row.m + 1).padStart(2, "0")}`;

    // 1. Rolling 6m
    const rMBucket = rollingMonthIndex.get(monthKey);
    if (rMBucket) addRowToBucket(rMBucket, row.isConfirmed, row.value);

    // 2. Rolling 12w
    if (row.ts >= weeklyStartMs && row.ts < endOfTodayUtc) {
      const weekIdx = Math.min(11, Math.max(0, Math.floor((row.ts - weeklyStartMs) / WEEK_MS)));
      addRowToBucket(weekly[weekIdx], row.isConfirmed, row.value);
    }

    // 3. Yearly summary
    const yBucket = yearBucketMap.get(row.y);
    if (yBucket) addRowToBucket(yBucket, row.isConfirmed, row.value);

    // 4. All-years continuous monthly
    const allMBucket = allMonthlyMap.get(monthKey);
    if (allMBucket) addRowToBucket(allMBucket, row.isConfirmed, row.value);

    // 5. Per-year monthly & weekly (W1..W52, Dec 31 / leap days folded cleanly into W52)
    const yearSeries = byYear[String(row.y)];
    if (yearSeries) {
      yearSeries.totalBookings += 1;
      if (row.isConfirmed) {
        yearSeries.confirmedCount += 1;
        yearSeries.confirmedValueEtb += row.value;
      }

      if (row.m < yearSeries.monthly.length) {
        addRowToBucket(yearSeries.monthly[row.m], row.isConfirmed, row.value);
      }

      const jan1Ms = Date.UTC(row.y, 0, 1);
      const doy = Math.floor((Date.UTC(row.y, row.m, row.d) - jan1Ms) / DAY_MS);
      const wIdx = Math.min(51, Math.max(0, Math.floor(doy / 7)));
      if (wIdx < yearSeries.weekly.length) {
        addRowToBucket(yearSeries.weekly[wIdx], row.isConfirmed, row.value);
      }
    }
  }

  return {
    monthly,
    weekly,
    availableYears,
    yearly,
    allYearsMonthly,
    byYear,
  };
}

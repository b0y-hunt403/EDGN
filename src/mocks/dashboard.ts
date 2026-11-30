import type { TrendPoint } from "@/components/shared/charts";

export const monthlyIssuance = [
  { label: "Mar", value: 184 },
  { label: "Apr", value: 221 },
  { label: "May", value: 248 },
  { label: "Jun", value: 276 },
  { label: "Jul", value: 294 },
  { label: "Aug", value: 312 },
];

export const weeklyActivity = [
  { label: "Sun", value: 142 },
  { label: "Mon", value: 196 },
  { label: "Tue", value: 318 },
  { label: "Wed", value: 224 },
  { label: "Thu", value: 251 },
  { label: "Fri", value: 189 },
  { label: "Sat", value: 112 },
];

export const portfolioTrendSeries: TrendPoint[] = [
  { label: "1 Aug", current: 18.4, previous: 14.2 },
  { label: "6 Aug", current: 21.8, previous: 16.5 },
  { label: "11 Aug", current: 19.6, previous: 18.1 },
  { label: "16 Aug", current: 27.4, previous: 20.3 },
  { label: "21 Aug", current: 25.1, previous: 21.8 },
  { label: "26 Aug", current: 31.6, previous: 23.4 },
  { label: "31 Aug", current: 34.8, previous: 24.9 },
];

export const issuanceTrendSeries: TrendPoint[] = [
  { label: "Mar", current: 184, previous: 152 },
  { label: "Apr", current: 221, previous: 178 },
  { label: "May", current: 248, previous: 195 },
  { label: "Jun", current: 276, previous: 224 },
  { label: "Jul", current: 294, previous: 246 },
  { label: "Aug", current: 312, previous: 268 },
];

export const apiTrafficTrendSeries: TrendPoint[] = [
  { label: "26 Aug", current: 12140, previous: 10400 },
  { label: "27 Aug", current: 14820, previous: 11900 },
  { label: "28 Aug", current: 13210, previous: 12450 },
  { label: "29 Aug", current: 17490, previous: 13800 },
  { label: "30 Aug", current: 18840, previous: 15100 },
  { label: "31 Aug", current: 21370, previous: 16200 },
  { label: "1 Sep", current: 19260, previous: 16900 },
];

export const guaranteeStatusDistribution = [
  { label: "Active", value: 68, color: "#15803D" },
  { label: "In review", value: 14, color: "#093566" },
  { label: "Pending approval", value: 10, color: "#D97706" },
  { label: "Expiring", value: 8, color: "#DC2626" },
];

export const bankExposure = [
  { label: "Bank", value: 780, display: "ETB 780M" },
  { label: "Awash", value: 612, display: "ETB 612M" },
  { label: "Dashen", value: 498, display: "ETB 498M" },
  { label: "Abyssinia", value: 356, display: "ETB 356M" },
  { label: "Coopbank", value: 289, display: "ETB 289M" },
];

export const guaranteeTypeDistribution = [
  { label: "Performance", value: 38, color: "#093566" },
  { label: "Advance payment", value: 25, color: "#D97706" },
  { label: "Payment", value: 19, color: "#15803D" },
  { label: "Bid/Tender", value: 18, color: "#64748B" },
];

export const dailyApiUsage = [
  { label: "26 Aug", value: 12140 },
  { label: "27 Aug", value: 14820 },
  { label: "28 Aug", value: 13210 },
  { label: "29 Aug", value: 17490 },
  { label: "30 Aug", value: 18840 },
  { label: "31 Aug", value: 21370 },
  { label: "1 Sep", value: 19260 },
];

// The token radar's model, radar-3: one sealed snapshot in, one ranked board out.
//
// The universe, in the snapshot's own terms. A protocol "records no token" when the snapshot
// carries no market cap, no CoinGecko id and no symbol for it. Of those, the ones that are a
// wrapped, staked or bridged product of a token that already trades — the house watchlist rule
// names them: Bridge, Canonical Bridge, Cross Chain Bridge, Liquid Staking, Liquid Restaking,
// Restaked BTC and CEX categories, a versioned name (a space then V2, 2.0 or the like), a whole
// word wrapped/staked/staking in the name, or a name beginning with an exchange's — are set
// aside, never ranked: their token exists, under another name. What remains is the pre-token
// universe, and the board ranks all of it, watchlist first by construction (the watchlist is a
// subset). Protocols whose token already trades are the comparables and the Live set, kept apart
// from the ranking: their market caps are facts, not models.
//
// Implied value follows only from the snapshot's own figures, in four steps:
//
//   1. size curve. Over the comparables (live, non-wrapped, market cap on a real TVL), a Huber
//      fit of log(mcap) on log(tvl): log mcap = a + b * log tvl. Each category then gets its
//      own slope and intercept, both shrunk toward the global line (slope by n / (n + 20),
//      intercept by n / (n + 2), re-centred at the category's mean size), so a category with
//      one comparable mostly borrows the market's verdict and a category with fourteen mostly
//      keeps its own. The shrinkage constants were picked on the held-out backtest below from
//      a small grid, and the dashboard says so. The curve's prediction at a protocol's TVL is
//      its base value, and the implied multiple (prediction / tvl) is clamped to [0.02, 3].
//   2. growth.  mult = 1 + 0.30 * tanh(clamp(change_7d, -80, 160) / 40): a hot week helps, a
//      cold week hurts, and neither can dominate — the curve carries the size, growth only
//      tilts it.
//   3. maturity. mult = 0.55 + 0.45 * log1p(age_days) / log1p(1460), capped at 1: time run
//      with no token counts, with diminishing returns. An unknown age uses the snapshot's
//      median listed age, stated wherever it is used.
//   4. implied = max(1, round(prediction * growthMult * maturityMult)).
//
// Two evidence layers ride on the same figures, both computed from the snapshot itself:
//
//   - Launch odds. Among a protocol's peers — protocols of a similar age band and size band,
//     wrapped products excluded — the share that already record a token, smoothed toward the
//     category's own launch rate (itself smoothed toward the global rate). Age and size carry
//     the signal; the category tilts it. A deterministic held-out split (FNV-1a of the slug)
//     scores the odds on protocols the table never saw: the AUC and calibration are reported,
//     not asserted.
//   - A valuation backtest. Every fifth comparable in slug order is held out, the curve is fit
//     without it, and its market cap is predicted: median absolute log error, the share within
//     a factor of two, and the coverage of the 80% residual interval are reported.
//
// Uncertainty is a deterministic bootstrap: the comparables are resampled with a fixed-seed
// PRNG (mulberry32, seed 20261114), the curve refit, and every row rescored, 240 times. Each
// row carries the 10th–90th percentile of its rank and of its implied value across the
// resamples. Two runs of the program write the same bytes: no clock, no Math.random, every
// iteration in sorted order.
//
// Farm economics are scenario arithmetic, labelled as such: for capital tiers of $100, $500 and
// $2,500, the share of the protocol's TVL the capital buys, what that share of the implied
// value would be (at the row's p10, point estimate and p90), the gas a costed plan spends, and
// the net. It is a way to compare farms, never a promise of a token or an airdrop.
//
// No protocol name is ever special-cased: the same functions score every row, and every
// constant below is stated in the dashboard.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  slope_shrink_k: number;
  intercept_shrink_k: number;
  huber_c: number;
  huber_iters: number;
  multiple_floor: number;
  multiple_cap: number;
  growth_weight: number;
  growth_scale: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  odds_smooth: number;
  category_smooth: number;
  bootstrap_runs: number;
  bootstrap_seed: number;
}

export const MODEL: ModelConstants = {
  slope_shrink_k: 20,
  intercept_shrink_k: 2,
  huber_c: 1.345,
  huber_iters: 12,
  multiple_floor: 0.02,
  multiple_cap: 3,
  growth_weight: 0.3,
  growth_scale: 40,
  growth_floor: -80,
  growth_cap: 160,
  maturity_floor: 0.55,
  maturity_range: 0.45,
  maturity_days: 1460,
  odds_smooth: 6,
  category_smooth: 8,
  bootstrap_runs: 240,
  bootstrap_seed: 20261114,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-3';

/** Capital tiers the farm economics are costed at, in dollars. */
export const CAPITAL_TIERS = [100, 500, 2500];

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 30;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One capital tier's farm economics for a row. */
export interface FarmTier {
  capital: number;
  tvl_share_pct: number;
  slice_low: number;
  slice_mid: number;
  slice_high: number;
  gas_total: number;
  net_mid: number;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: null;
  listed_at: string | null;
  gecko_id: null;
  symbol: null;
  token_status: 'pre-token';
  on_watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  launch_odds: number;
  rank_range: [number, number];
  value_range: [number, number];
  model: {
    curve_prediction_usd: number;
    curve_multiple: number;
    category_intercept: number;
    category_slope: number;
    slope: number;
    comparable_count: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
    peer_count: number;
    peer_launched: number;
    category_base_rate: number;
  };
  farm_economics: { hold_days: number; gas_per_tx: number; tiers: FarmTier[] };
  farm_steps: string[];
}

/** The dashboard's view of one row: everything the detail view shows, recomputable in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  on_watchlist: boolean;
  implied_value_usd: number;
  launch_odds: number;
  rank_range: [number, number];
  value_range: [number, number];
  curve_prediction_usd: number;
  curve_multiple: number;
  category_intercept: number;
  category_slope: number;
  comparable_count: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  peer_count: number;
  peer_launched: number;
  category_base_rate: number;
  hold_days: number;
  gas_per_tx: number;
  tiers: FarmTier[];
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  ratio: number | null;
}

/** A protocol set aside: records no token, but is a wrapped/staked/bridged product of one. */
export interface ExcludedRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  reason: string;
}

/** One category's curve: its comparables, its shrunk intercept offset, its multiple at $100M. */
export interface CategoryCurve {
  category: string;
  comparable_count: number;
  intercept: number;
  slope: number;
  offset: number;
  median_ratio: number;
  multiple_at_100m: number;
}

/** One comparable: a live protocol whose market cap anchors the curve. */
export interface ComparableRow {
  slug: string;
  name: string;
  category: string;
  tvl_usd: number;
  mcap_usd: number;
  ratio: number;
}

/** The evidence the dashboard reports: a valuation backtest and an odds held-out check. */
export interface Validation {
  backtest: {
    n_train: number;
    n_test: number;
    median_abs_log_error: number;
    within_2x_share: number;
    interval80_coverage: number;
    slope: number;
    intercept: number;
  };
  odds: {
    n_test: number;
    n_launched: number;
    base_rate: number;
    auc: number;
    mean_predicted: number;
    observed_rate: number;
  };
}

/** Everything the dashboard renders, from the snapshot. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  unknown_age_days: number;
  counts: {
    protocols: number;
    live: number;
    no_token: number;
    excluded_products: number;
    ranked: number;
    watchlist: number;
    comparables: number;
  };
  curve: { intercept: number; slope: number; n: number; residual_sigma: number; categories: CategoryCurve[] };
  validation: Validation;
  rows: RadarRow[];
  live: LiveRow[];
  excluded: ExcludedRow[];
  comparables: ComparableRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const round2 = (n: number): number => Math.round(n * 100) / 100;
/** Ten places: what the dashboard needs to recompute a row to the same dollar. */
const round10 = (n: number): number => Math.round(n * 1e10) / 1e10;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Clamp `v` into [lo, hi]. */
function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The median of an array of finite numbers; 0 when it is empty. */
function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** The q-quantile of a sorted array (nearest-rank, deterministic). */
function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const idx = clamp(Math.floor(q * sorted.length), 0, sorted.length - 1);
  return sorted[idx]!;
}

/** mulberry32: a small deterministic PRNG; the same seed writes the same board. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a over a slug: the deterministic held-out split for the odds check. */
function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// --- the universe ---------------------------------------------------------------------------

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const PRODUCT_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Cross Chain Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** Whether a protocol records no token at all. */
export function recordsNoToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Why a protocol is a wrapped/staked/bridged product of a trading token, or null. */
export function productReason(p: SnapshotProtocol): string | null {
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) return `${p.category}: a product of a token that already trades`;
  if (VERSIONED.test(p.name)) return 'a versioned pool of another protocol';
  if (WRAPPED_WORD.test(p.name)) return 'a wrapped or staked product in its own name';
  for (const ex of EXCHANGE_PREFIXES) if (p.name.startsWith(ex)) return `an exchange product (${ex})`;
  return null;
}

/** Whether a protocol is one the board may rank: records no token, and no product of one. */
export function isRankable(p: SnapshotProtocol): boolean {
  return recordsNoToken(p) && productReason(p) === null;
}

/** Whether a protocol anchors the curve: a live token, not a wrapped product, real figures. */
export function isComparable(p: SnapshotProtocol): boolean {
  return p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && productReason(p) === null;
}

function categoryOf(p: SnapshotProtocol): string {
  return p.category ?? 'Other';
}

// --- the size curve -------------------------------------------------------------------------

interface CurveFit {
  intercept: number;
  slope: number;
  sigma: number;
  n: number;
  /** Per-category intercept (shrunk, re-centred at the category's mean size), keyed by category. */
  intercepts: Map<string, number>;
  /** Per-category slope, shrunk toward the global slope. */
  slopes: Map<string, number>;
  counts: Map<string, number>;
  medianRatios: Map<string, number>;
}

/** Weighted least squares of y on x, returning [intercept, slope]. */
function wls(xs: number[], ys: number[], ws: number[]): [number, number] {
  let sw = 0;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < xs.length; i++) {
    sw += ws[i]!;
    sx += ws[i]! * xs[i]!;
    sy += ws[i]! * ys[i]!;
  }
  const mx = sx / sw;
  const my = sy / sw;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i]! - mx;
    sxx += ws[i]! * dx * dx;
    sxy += ws[i]! * dx * (ys[i]! - my);
  }
  const slope = sxx > 0 ? sxy / sxx : 0;
  return [my - slope * mx, slope];
}

/**
 * Fit the size curve on comparables: a global Huber IRLS of log(mcap) on log(tvl), then each
 * category's own Huber line shrunk toward the global one — slope by n / (n + slope_shrink_k),
 * intercept re-centred at the category's mean log-TVL and shrunk by n / (n + intercept_shrink_k).
 * Categories with fewer than three comparables keep the global slope.
 */
export function fitCurve(comps: SnapshotProtocol[], model: ModelConstants): CurveFit {
  const xs = comps.map((p) => Math.log(p.tvl_usd));
  const ys = comps.map((p) => Math.log(p.mcap_usd!));
  let ws = comps.map(() => 1);
  let [a, b] = wls(xs, ys, ws);
  for (let iter = 0; iter < model.huber_iters; iter++) {
    const resid = ys.map((y, i) => y - (a + b * xs[i]!));
    const scale = 1.4826 * median(resid.map((r) => Math.abs(r - median(resid)))) || 1;
    ws = resid.map((r) => {
      const u = Math.abs(r) / (model.huber_c * scale);
      return u <= 1 ? 1 : 1 / u;
    });
    [a, b] = wls(xs, ys, ws);
  }
  const byCat = new Map<string, number[]>();
  const ratios = new Map<string, number[]>();
  comps.forEach((p, i) => {
    const cat = categoryOf(p);
    const list = byCat.get(cat);
    if (list) list.push(i);
    else byCat.set(cat, [i]);
    const rlist = ratios.get(cat);
    const ratio = p.mcap_usd! / p.tvl_usd;
    if (rlist) rlist.push(ratio);
    else ratios.set(cat, [ratio]);
  });
  const intercepts = new Map<string, number>();
  const slopes = new Map<string, number>();
  const counts = new Map<string, number>();
  const medianRatios = new Map<string, number>();
  for (const [cat, idx] of byCat) {
    const n = idx.length;
    const mx = idx.reduce((s, i) => s + xs[i]!, 0) / n;
    const my = idx.reduce((s, i) => s + ys[i]!, 0) / n;
    let slope = b;
    if (n >= 3) {
      const cxs = idx.map((i) => xs[i]!);
      const cys = idx.map((i) => ys[i]!);
      let cws = idx.map(() => 1);
      let catSlope = b;
      for (let iter = 0; iter < model.huber_iters; iter++) {
        const [ca, cb] = wls(cxs, cys, cws);
        catSlope = cb;
        const cresid = cys.map((y, j) => y - (ca + cb * cxs[j]!));
        const cscale = 1.4826 * median(cresid.map((r) => Math.abs(r - median(cresid)))) || 1;
        cws = cresid.map((r) => {
          const u = Math.abs(r) / (model.huber_c * cscale);
          return u <= 1 ? 1 : 1 / u;
        });
      }
      slope = (n * catSlope + model.slope_shrink_k * b) / (n + model.slope_shrink_k);
    }
    slopes.set(cat, slope);
    intercepts.set(cat, (n * (my - slope * mx) + model.intercept_shrink_k * a) / (n + model.intercept_shrink_k));
    counts.set(cat, n);
    medianRatios.set(cat, median(ratios.get(cat)!));
  }
  const resid = comps.map((p, i) => ys[i]! - ((intercepts.get(categoryOf(p)) ?? a) + (slopes.get(categoryOf(p)) ?? b) * xs[i]!));
  const sigma = Math.sqrt(resid.reduce((s, r) => s + r * r, 0) / Math.max(1, resid.length - 2));
  return { intercept: a, slope: b, sigma, n: comps.length, intercepts, slopes, counts, medianRatios };
}

/** The curve's prediction for a protocol: a market cap at its TVL, multiple clamped. */
function curvePrediction(p: SnapshotProtocol, fit: CurveFit, model: ModelConstants): { prediction: number; multiple: number; intercept: number; slope: number; count: number } {
  const cat = categoryOf(p);
  const intercept = fit.intercepts.get(cat) ?? fit.intercept;
  const slope = fit.slopes.get(cat) ?? fit.slope;
  const raw = Math.exp(intercept + slope * Math.log(Math.max(1, p.tvl_usd)));
  const multiple = clamp(raw / Math.max(1, p.tvl_usd), model.multiple_floor, model.multiple_cap);
  return { prediction: p.tvl_usd * multiple, multiple, intercept, slope, count: fit.counts.get(cat) ?? 0 };
}

/** The growth multiplier: a tanh tilt, so one week can neither crown nor bury a protocol. */
export function growthMultiplier(change7d: number | null, model: ModelConstants): { pct: number; mult: number } {
  const pct = clamp(finite(change7d, 0), model.growth_floor, model.growth_cap);
  return { pct, mult: 1 + model.growth_weight * Math.tanh(pct / model.growth_scale) };
}

/** The maturity multiplier: log-age, diminishing returns to time run with no token. */
export function maturityMultiplier(age: number | null, unknownAge: number, model: ModelConstants): number {
  const days = clamp(age ?? unknownAge, 0, model.maturity_days);
  return model.maturity_floor + model.maturity_range * (Math.log1p(days) / Math.log1p(model.maturity_days));
}

/** One protocol's implied value and its decomposition under a fitted curve. */
function scoreProtocol(
  p: SnapshotProtocol,
  asOf: string,
  fit: CurveFit,
  model: ModelConstants,
  unknownAge: number,
): { implied: number; prediction: number; multiple: number; intercept: number; slope: number; count: number; growthPct: number; growthMult: number; maturityMult: number; age: number | null } {
  const age = ageDays(asOf, p.listed_at);
  const cp = curvePrediction(p, fit, model);
  const g = growthMultiplier(p.change_7d, model);
  const m = maturityMultiplier(age, unknownAge, model);
  const implied = Math.max(1, Math.round(cp.prediction * g.mult * m));
  return {
    implied,
    prediction: Math.round(cp.prediction),
    multiple: cp.multiple,
    intercept: cp.intercept,
    slope: cp.slope,
    count: cp.count,
    growthPct: g.pct,
    growthMult: g.mult,
    maturityMult: m,
    age,
  };
}

// --- launch odds ----------------------------------------------------------------------------

function ageBand(age: number | null): number {
  if (age === null) return 4;
  if (age < 180) return 0;
  if (age < 365) return 1;
  if (age < 730) return 2;
  return 3;
}

function sizeBand(tvl: number): number {
  if (tvl < 25_000_000) return 0;
  if (tvl < 100_000_000) return 1;
  if (tvl < 500_000_000) return 2;
  return 3;
}

interface OddsTable {
  globalRate: number;
  categoryRate: Map<string, number>;
  cells: Map<string, { n: number; launched: number }>;
}

/** Build the peer odds table from a protocol set (wrapped products excluded by the caller).
 *  Cells are age band x size band — where the held-out check finds the signal — and each
 *  cell's prior is the protocol's category launch rate. */
function buildOddsTable(peers: SnapshotProtocol[], asOf: string, model: ModelConstants): OddsTable {
  const launched = (p: SnapshotProtocol): boolean => !recordsNoToken(p);
  const totalLaunched = peers.filter(launched).length;
  const globalRate = peers.length > 0 ? totalLaunched / peers.length : 0;
  const catTotals = new Map<string, { n: number; launched: number }>();
  const cells = new Map<string, { n: number; launched: number }>();
  for (const p of peers) {
    const cat = categoryOf(p);
    const ct = catTotals.get(cat) ?? { n: 0, launched: 0 };
    ct.n += 1;
    if (launched(p)) ct.launched += 1;
    catTotals.set(cat, ct);
    const key = `${ageBand(ageDays(asOf, p.listed_at))}|${sizeBand(p.tvl_usd)}`;
    const cell = cells.get(key) ?? { n: 0, launched: 0 };
    cell.n += 1;
    if (launched(p)) cell.launched += 1;
    cells.set(key, cell);
  }
  const categoryRate = new Map<string, number>();
  for (const [cat, ct] of catTotals) {
    categoryRate.set(cat, (ct.launched + model.category_smooth * globalRate) / (ct.n + model.category_smooth));
  }
  return { globalRate, categoryRate, cells };
}

/** A protocol's launch odds from the table, with its peer counts for the detail view. */
function oddsFor(p: SnapshotProtocol, asOf: string, table: OddsTable, model: ModelConstants): { odds: number; peers: number; launched: number; baseRate: number } {
  const cat = categoryOf(p);
  const baseRate = table.categoryRate.get(cat) ?? table.globalRate;
  const cell = table.cells.get(`${ageBand(ageDays(asOf, p.listed_at))}|${sizeBand(p.tvl_usd)}`);
  const n = cell ? cell.n : 0;
  const launched = cell ? cell.launched : 0;
  const odds = (launched + model.odds_smooth * baseRate) / (n + model.odds_smooth);
  return { odds: clamp(odds, 0.001, 0.999), peers: n, launched, baseRate };
}

/** The AUC of scores against binary labels (rank-sum form, ties at half credit). */
function auc(scores: number[], labels: boolean[]): number {
  const pos = scores.filter((_, i) => labels[i]);
  const neg = scores.filter((_, i) => !labels[i]);
  if (pos.length === 0 || neg.length === 0) return 0.5;
  let wins = 0;
  for (const s of pos) for (const t of neg) wins += s > t ? 1 : s === t ? 0.5 : 0;
  return wins / (pos.length * neg.length);
}

// --- farm economics ---------------------------------------------------------------------------

/** Estimated gas for one transaction, by the chain a farm would run on. Estimates, stated. */
const GAS_BY_CHAIN: Record<string, number> = {
  Ethereum: 12,
  Bitcoin: 6,
  Tron: 1,
  Solana: 0.5,
  Sui: 0.5,
  'Hyperliquid L1': 1,
  Monad: 1,
  Plasma: 1,
  Sonic: 1,
  'Robinhood Chain': 1,
};
const GAS_DEFAULT = 1.5;
const GAS_UNKNOWN = 3;

function gasFor(p: SnapshotProtocol): number {
  if (p.chains.length === 0) return GAS_UNKNOWN;
  return GAS_BY_CHAIN[p.chains[0]!] ?? GAS_DEFAULT;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 90;
  if (age < 365) return 60;
  if (age < 730) return 45;
  return 30;
}

/** The costed tiers: TVL share, pro-rata slice of the implied value, gas, and the net. */
function farmEconomics(p: SnapshotProtocol, age: number | null, implied: number, valueRange: [number, number]): { hold_days: number; gas_per_tx: number; tiers: FarmTier[] } {
  const hold = holdDaysFor(age);
  const gas = gasFor(p);
  const weeks = Math.ceil(hold / 7);
  // Setup (2 tx), one qualifying action a week, exit (1 tx): the plan's transaction count.
  const gasTotal = round2(gas * (3 + weeks));
  const tiers = CAPITAL_TIERS.map((capital) => {
    const share = capital / (p.tvl_usd + capital);
    const slice = (v: number): number => round2(share * v);
    return {
      capital,
      tvl_share_pct: round4(share * 100),
      slice_low: slice(valueRange[0]),
      slice_mid: slice(implied),
      slice_high: slice(valueRange[1]),
      gas_total: gasTotal,
      net_mid: round2(slice(implied) - gasTotal),
    };
  });
  return { hold_days: hold, gas_per_tx: gas, tiers };
}

// --- farm steps ---------------------------------------------------------------------------------

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

function fmtUsdShort(n: number): string {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${Math.round(n)}`;
}

/** The category's first action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the supply open.`;
  if (c.includes('dex') || c.includes('liquidity')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('yield') || c.includes('leveraged farm') || c.includes('farm')) return `Deposit $${capital} of USDC into ${name}'s highest-TVL vault on ${chain} and keep the shares.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} on ${chain} and keep the receipt token.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis trad') || c.includes('synthetic') || c.includes('option')) return `Deposit $${capital} of USDC as margin on ${name} on ${chain} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name} on ${chain}.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('risk')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa') || c.includes('btc')) return `Mint $${capital} of ${name}'s yield-bearing asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  if (c.includes('payment') || c.includes('card')) return `Route $${capital} of payments through ${name} on ${chain} and keep the receipts.`;
  if (c.includes('launchpad')) return `Commit $${capital} to the next ${name} sale on ${chain} and hold the allocation.`;
  if (c.includes('chain')) return `Bridge $${capital} to ${name}'s chain and use one of its native apps each week.`;
  if (c.includes('index')) return `Buy $${capital} of ${name}'s index token on ${chain} and hold it.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The category's second action: a different verb, so the plan is a routine, not one deposit. */
function secondActionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  const small = Math.max(10, Math.round(capital / 5));
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Borrow $${small} against the supply on ${name} and repay it within the week, so the position shows both sides.`;
  if (c.includes('dex') || c.includes('liquidity')) return `Swap $${small} through ${name}'s pool on ${chain} once, using the same wallet.`;
  if (c.includes('yield') || c.includes('leveraged farm') || c.includes('farm')) return `Move $${small} between two ${name} vaults on ${chain} and note which one pays more.`;
  if (c.includes('bridge')) return `Bridge $${small} back through ${name} so the round trip is on record.`;
  if (c.includes('staking') || c.includes('restak')) return `Delegate a second, smaller stake through ${name} on ${chain} and leave both staked.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis trad') || c.includes('synthetic') || c.includes('option')) return `Close the hedge on ${name} and open a fresh one half its size, keeping the margin in place.`;
  if (c.includes('prediction')) return `Settle one ${name} position and open a new one on a different market.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('risk')) return `Rebalance $${small} into a second ${name} vault on ${chain}.`;
  if (c.includes('stable')) return `Swap $${small} of the stable asset back through ${name} and re-enter.`;
  if (c.includes('rwa') || c.includes('btc')) return `Check ${name}'s yield accrual on ${chain} and record the week's payout in the farm log.`;
  if (c.includes('insurance')) return `File a test quote on ${name} for a second cover and compare the premium.`;
  if (c.includes('payment') || c.includes('card')) return `Send a second $${small} payment through ${name} on ${chain}.`;
  if (c.includes('launchpad')) return `Vote in ${name}'s next allocation round on ${chain} with the same wallet.`;
  if (c.includes('chain')) return `Use a second native app on ${name} and keep both apps active weekly.`;
  if (c.includes('index')) return `Rebalance $${small} into a second ${name} index on ${chain}.`;
  return `Make a second, smaller deposit of $${small} into ${name} on ${chain}.`;
}

/**
 * A protocol's farm plan: eight costed steps derived from its own record — category, chain,
 * TVL share, age and the model's value range — never from a hand-written list of names. The
 * plan is written at the middle capital tier; the dashboard costs all three.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, implied: number, valueRange: [number, number]): FarmStep[] {
  const chain = chainOf(p);
  const capital = 500;
  const econ = farmEconomics(p, age, implied, valueRange);
  const mid = econ.tiers[1]!;
  const hold = econ.hold_days;
  const weeks = Math.ceil(hold / 7);
  const gas = econ.gas_per_tx;
  const growth = p.change_7d === null ? 'no 7-day change on record' : `${p.change_7d >= 0 ? '+' : ''}${p.change_7d.toFixed(2)}% in 7 days`;
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline. Fund it with $${capital} plus about $${Math.ceil(mid.gas_total + 5)} for gas across the whole plan.`,
      cost: `about $${gas} of gas for the first transaction on ${chain}`,
      time: '5 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital and about $${gas} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: secondActionFor(p, capital, chain),
      cost: `about $${gas} of gas`,
      time: '10 minutes',
    },
    {
      text: `Make one qualifying action each week for ${weeks} weeks — a deposit, a borrow, a swap or a vote — and never let a week pass with no activity; ${p.name} holds ${fmtUsdShort(p.tvl_usd)} of TVL and moved ${growth}.`,
      cost: `about $${gas} of gas a week, $${round2(gas * weeks)} over the hold`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot. At $${capital} the position is ${mid.tvl_share_pct.toFixed(5)}% of ${p.name}'s TVL; a pro-rata slice of its ${fmtUsdShort(implied)} implied value is about ${fmtUsdShort(mid.slice_mid)} (range ${fmtUsdShort(mid.slice_low)}–${fmtUsdShort(mid.slice_high)}) before any points weighting — scenario arithmetic, not a promise.`,
      cost: `the $${capital} stays in the position; total plan gas about $${mid.gas_total}`,
      time: `${hold} days`,
    },
    {
      text: `Halfway through the hold, compare ${p.name}'s TVL and weekly activity with the day you entered; if TVL has fallen by more than a third, halve the position and keep the rest for the full window.`,
      cost: `about $${gas} of gas if you rebalance`,
      time: '10 minutes',
    },
    {
      text: `Before you withdraw, open ${p.name}'s own points or rewards page and claim only from the link it publishes; a link in a chat or a search ad is never the claim page.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log, with the unwind in one step: withdraw, swap back to USDC, and bridge home if the funds started on another chain.`,
      cost: `about $${gas} of gas to exit`,
      time: '5 minutes',
    },
  ];
}

// --- validation ---------------------------------------------------------------------------------

/** The valuation backtest: hold out every fifth comparable, predict it from the rest. */
function backtest(comps: SnapshotProtocol[], model: ModelConstants): Validation['backtest'] {
  const sorted = [...comps].sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  const train = sorted.filter((_, i) => i % 5 !== 4);
  const test = sorted.filter((_, i) => i % 5 === 4);
  const fit = fitCurve(train, model);
  const trainResid = train
    .map((p) => Math.log(p.mcap_usd!) - Math.log(curvePrediction(p, fit, model).prediction))
    .sort((a, b) => a - b);
  const lo = quantile(trainResid, 0.1);
  const hi = quantile(trainResid, 0.9);
  let absErr = 0;
  let within = 0;
  let covered = 0;
  const errs: number[] = [];
  for (const p of test) {
    const pred = curvePrediction(p, fit, model).prediction;
    const err = Math.abs(Math.log(pred / p.mcap_usd!));
    errs.push(err);
    absErr += err;
    if (err <= Math.log(2)) within += 1;
    const resid = Math.log(p.mcap_usd!) - Math.log(pred);
    if (resid >= lo && resid <= hi) covered += 1;
  }
  return {
    n_train: train.length,
    n_test: test.length,
    median_abs_log_error: round4(median(errs)),
    within_2x_share: round4(test.length > 0 ? within / test.length : 0),
    interval80_coverage: round4(test.length > 0 ? covered / test.length : 0),
    slope: round4(fit.slope),
    intercept: round4(fit.intercept),
  };
}

/** The odds held-out check: fit the table on one slug-hash half, score the other. */
function oddsCheck(peers: SnapshotProtocol[], asOf: string, model: ModelConstants): Validation['odds'] {
  const train = peers.filter((p) => fnv1a(p.slug) % 2 === 1);
  const test = peers.filter((p) => fnv1a(p.slug) % 2 === 0);
  const table = buildOddsTable(train, asOf, model);
  const scores: number[] = [];
  const labels: boolean[] = [];
  let predSum = 0;
  for (const p of test) {
    const o = oddsFor(p, asOf, table, model).odds;
    scores.push(o);
    labels.push(!recordsNoToken(p));
    predSum += o;
  }
  const launched = labels.filter(Boolean).length;
  return {
    n_test: test.length,
    n_launched: launched,
    base_rate: round4(table.globalRate),
    auc: round4(auc(scores, labels)),
    mean_predicted: round4(test.length > 0 ? predSum / test.length : 0),
    observed_rate: round4(test.length > 0 ? launched / test.length : 0),
  };
}

// --- the board ----------------------------------------------------------------------------------

/** The snapshot's median listed age: what an unknown age is scored as, stated in the dashboard. */
export function medianListedAge(snapshot: Snapshot): number {
  const ages = snapshot.protocols
    .map((p) => ageDays(snapshot.as_of, p.listed_at))
    .filter((a): a is number => a !== null);
  return Math.round(median(ages));
}

/** Score and rank the whole pre-token universe under one fitted curve. */
function scoreAll(ranked: SnapshotProtocol[], snapshot: Snapshot, fit: CurveFit, model: ModelConstants, unknownAge: number): Map<string, ReturnType<typeof scoreProtocol>> {
  const out = new Map<string, ReturnType<typeof scoreProtocol>>();
  for (const p of ranked) out.set(p.slug, scoreProtocol(p, snapshot.as_of, fit, model, unknownAge));
  return out;
}

/** Ranks 1..n by implied value, ties by slug: the board's one ordering. */
function rankOrder(scored: Map<string, { implied: number }>): string[] {
  return [...scored.entries()]
    .sort((a, b) => b[1].implied - a[1].implied || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([slug]) => slug);
}

/**
 * The bootstrap: resample the comparables with the fixed-seed PRNG, refit, rescore, and
 * collect each row's rank and implied value. Returns per-slug p10/p90 ranges.
 */
function bootstrapRanges(
  ranked: SnapshotProtocol[],
  comps: SnapshotProtocol[],
  snapshot: Snapshot,
  model: ModelConstants,
  unknownAge: number,
): Map<string, { rankRange: [number, number]; valueRange: [number, number] }> {
  const rand = mulberry32(model.bootstrap_seed);
  const ranks = new Map<string, number[]>();
  const values = new Map<string, number[]>();
  for (const p of ranked) {
    ranks.set(p.slug, []);
    values.set(p.slug, []);
  }
  for (let run = 0; run < model.bootstrap_runs; run++) {
    const sample: SnapshotProtocol[] = [];
    for (let i = 0; i < comps.length; i++) sample.push(comps[Math.floor(rand() * comps.length)]!);
    const fit = fitCurve(sample, model);
    const scored = scoreAll(ranked, snapshot, fit, model, unknownAge);
    const order = rankOrder(scored);
    order.forEach((slug, i) => {
      ranks.get(slug)!.push(i + 1);
      values.get(slug)!.push(scored.get(slug)!.implied);
    });
  }
  const out = new Map<string, { rankRange: [number, number]; valueRange: [number, number] }>();
  for (const p of ranked) {
    const rs = [...ranks.get(p.slug)!].sort((a, b) => a - b);
    const vs = [...values.get(p.slug)!].sort((a, b) => a - b);
    out.set(p.slug, {
      rankRange: [quantile(rs, 0.1), quantile(rs, 0.9)],
      valueRange: [quantile(vs, 0.1), quantile(vs, 0.9)],
    });
  }
  return out;
}

/** The ranked board: every rankable pre-token protocol, strongest first, ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const unknownAge = medianListedAge(snapshot);
  const comps = snapshot.protocols.filter(isComparable);
  const ranked = snapshot.protocols.filter(isRankable);
  const peers = snapshot.protocols.filter((p) => productReason(p) === null);
  const fit = fitCurve(comps, model);
  const oddsTable = buildOddsTable(peers, snapshot.as_of, model);
  const scored = scoreAll(ranked, snapshot, fit, model, unknownAge);
  const order = rankOrder(scored);
  const ranges = bootstrapRanges(ranked, comps, snapshot, model, unknownAge);
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const watchlist = new Set(snapshot.watchlist);

  const board: BoardRow[] = order.map((slug, i) => {
    const p = bySlug.get(slug)!;
    const s = scored.get(slug)!;
    const o = oddsFor(p, snapshot.as_of, oddsTable, model);
    const range = ranges.get(slug)!;
    const econ = farmEconomics(p, s.age, s.implied, range.valueRange);
    return {
      rank: i + 1,
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: null,
      listed_at: p.listed_at,
      gecko_id: null,
      symbol: null,
      token_status: 'pre-token',
      on_watchlist: watchlist.has(p.slug),
      age_days: s.age,
      implied_value_usd: s.implied,
      launch_odds: round4(o.odds),
      rank_range: range.rankRange,
      value_range: range.valueRange,
      model: {
        curve_prediction_usd: s.prediction,
        curve_multiple: round4(s.multiple),
        // Ten places: the dashboard recomputes the row from these two numbers, and four
        // places would move a large row by thousands of dollars.
        category_intercept: round10(s.intercept),
        category_slope: round10(s.slope),
        slope: round4(fit.slope),
        comparable_count: s.count,
        growth_pct: round2(s.growthPct),
        growth_multiplier: round4(s.growthMult),
        maturity_multiplier: round4(s.maturityMult),
        age_days: s.age,
        peer_count: o.peers,
        peer_launched: o.launched,
        category_base_rate: round4(o.baseRate),
      },
      farm_economics: econ,
      farm_steps: farmSteps(p, s.age, s.implied, range.valueRange).map(stepText),
    };
  });

  const categories: CategoryCurve[] = [...fit.intercepts.entries()]
    .map(([category, intercept]) => {
      const slope = fit.slopes.get(category) ?? fit.slope;
      const at100m = Math.exp(intercept + slope * Math.log(100_000_000)) / 100_000_000;
      return {
        category,
        comparable_count: fit.counts.get(category) ?? 0,
        intercept: round4(intercept),
        slope: round4(slope),
        offset: round4(intercept - fit.intercept),
        median_ratio: round4(fit.medianRatios.get(category) ?? 0),
        multiple_at_100m: round4(clamp(at100m, model.multiple_floor, model.multiple_cap)),
      };
    })
    .sort((a, b) => (a.category < b.category ? -1 : a.category > b.category ? 1 : 0));

  const liveAll = snapshot.protocols.filter((p) => !recordsNoToken(p) && productReason(p) === null);
  const live: LiveRow[] = [...liveAll]
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1))
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      ratio: p.mcap_usd !== null && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
    }));

  const excluded: ExcludedRow[] = snapshot.protocols
    .filter((p) => recordsNoToken(p) && productReason(p) !== null)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1))
    .map((p) => ({ slug: p.slug, name: p.name, category: p.category, tvl_usd: p.tvl_usd, reason: productReason(p)! }));

  const comparables: ComparableRow[] = [...comps]
    .sort((a, b) => (a.slug < b.slug ? -1 : 1))
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: categoryOf(p),
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd!,
      ratio: round4(p.mcap_usd! / p.tvl_usd),
    }));

  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    unknown_age_days: unknownAge,
    counts: {
      protocols: snapshot.protocols.length,
      live: snapshot.protocols.filter((p) => !recordsNoToken(p)).length,
      no_token: snapshot.protocols.filter(recordsNoToken).length,
      excluded_products: excluded.length,
      ranked: board.length,
      watchlist: snapshot.watchlist.length,
      comparables: comps.length,
    },
    curve: {
      intercept: round4(fit.intercept),
      slope: round4(fit.slope),
      n: fit.n,
      residual_sigma: round4(fit.sigma),
      categories,
    },
    validation: {
      backtest: backtest(comps, model),
      odds: oddsCheck(peers, snapshot.as_of, model),
    },
    rows: board.map((r) => ({
      rank: r.rank,
      slug: r.slug,
      name: r.name,
      category: r.category,
      chains: r.chains,
      tvl_usd: r.tvl_usd,
      change_7d: r.change_7d,
      listed_at: r.listed_at,
      age_days: r.age_days,
      on_watchlist: r.on_watchlist,
      implied_value_usd: r.implied_value_usd,
      launch_odds: r.launch_odds,
      rank_range: r.rank_range,
      value_range: r.value_range,
      curve_prediction_usd: r.model.curve_prediction_usd,
      curve_multiple: r.model.curve_multiple,
      category_intercept: r.model.category_intercept,
      category_slope: r.model.category_slope,
      comparable_count: r.model.comparable_count,
      growth_multiplier: r.model.growth_multiplier,
      maturity_multiplier: r.model.maturity_multiplier,
      peer_count: r.model.peer_count,
      peer_launched: r.model.peer_launched,
      category_base_rate: r.model.category_base_rate,
      hold_days: r.farm_economics.hold_days,
      gas_per_tx: r.farm_economics.gas_per_tx,
      tiers: r.farm_economics.tiers,
      farm_steps: r.farm_steps,
    })),
    live,
    excluded,
    comparables,
  };
  return { board, radar };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  return buildBoard(snapshot, model);
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, values, farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100 || board.length > 4000) return `the board holds ${board.length} rows, outside 100..4000`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.trim().length < 20 || s.trim().length > 600) return `${r.slug} has a farm step of ${s.trim().length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}

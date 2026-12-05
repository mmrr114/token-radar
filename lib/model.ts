// The token radar's model: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and may add
// pre-token protocols below the watchlist floor: the early rows the radar exists to find. A protocol is
// pre-token when its index entry records no token (no market cap, no CoinGecko id, no symbol); the
// snapshot's live-token protocols are kept apart and shown as the market's own values, never mixed into
// the ranked board.
//
// Implied value follows only from the snapshot's own figures, through one function applied uniformly
// to every protocol. No protocol name is ever special-cased.
//
//   base      = tvl_usd x BASE_MULTIPLE
//   category  = CATEGORY_MULTIPLES[category]          (1.00 when the category names none)
//   growth    = clamp(change_7d, -60, 120) per cent
//   growthMult= 1 + (growth / 100) x GROWTH_WEIGHT
//   chains    = 1 + CHAIN_STEP x min(chains, CHAIN_CAP)
//   age curve = MATURITY_FLOOR + MATURITY_RANGE x (1 - exp(-age_days / AGE_HALF_LIFE))
//               (age_days unknown: 365; a protocol that has run longer with no token is worth more)
//   scale     = clamp((tvl_usd / SCALE_REF) ^ SCALE_EXPONENT, SCALE_FLOOR, 1)
//               (mega-TVL is priced nearer book value, so the model can reorder the mid-field)
//   implied   = max(1, round(base x category x growthMult x chains x age curve x scale))
//
// Category multiples reward the businesses whose cash flows a token would capture first: risk
// curators and chains at 1.15, RWA and capital allocators at 1.10, yield and basis trading at 1.05,
// lending and CDP at par, DEX and derivatives at 0.95, staking pools and governance wrappers at 0.90.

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

/** The model's constants, as the dashboard states them and the sandbox may change them. */
export interface ModelConstants {
  base_multiple: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  chain_step: number;
  chain_cap: number;
  maturity_floor: number;
  maturity_range: number;
  age_half_life: number;
  unknown_age_days: number;
  scale_ref: number;
  scale_exponent: number;
  scale_floor: number;
}

export const MODEL: ModelConstants = {
  base_multiple: 0.25,
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 120,
  chain_step: 0.04,
  chain_cap: 12,
  maturity_floor: 0.55,
  maturity_range: 0.45,
  age_half_life: 540,
  unknown_age_days: 365,
  scale_ref: 100_000_000,
  scale_exponent: -0.05,
  scale_floor: 0.85,
};

/** Category multiples, by the snapshot's own category string. A category not listed here scores 1.00. */
export const CATEGORY_MULTIPLES: Record<string, number> = {
  'Risk Curators': 1.15,
  Chain: 1.15,
  RWA: 1.1,
  'Onchain Capital Allocator': 1.1,
  Yield: 1.05,
  'Basis Trading': 1.05,
  Dexs: 0.95,
  Derivatives: 0.95,
  Insurance: 0.95,
  Payments: 0.95,
  'Staking Pool': 0.9,
  'Governance Incentives': 0.9,
  'Stablecoin Wrapper': 0.9,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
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
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    base_multiple: number;
    category_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    chain_multiplier: number;
    maturity_multiplier: number;
    scale_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with the farm plan carried over from board.json. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  growth_multiplier: number;
  chain_multiplier: number;
  maturity_multiplier: number;
  scale_multiplier: number;
  category_multiple: number;
  watchlist: boolean;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The category multiple for a protocol: its category's entry, or 1.00 when it names none. */
export function categoryMultiple(p: SnapshotProtocol): number {
  if (p.category === null) return 1;
  return CATEGORY_MULTIPLES[p.category] ?? 1;
}

/** Every multiplier and the implied value one protocol gets under `model`. */
export function impliedValue(protocol: SnapshotProtocol, asOf: string, model: ModelConstants): {
  implied: number;
  categoryMult: number;
  growthPct: number;
  growthMult: number;
  chainMult: number;
  maturityMult: number;
  scaleMult: number;
  age: number | null;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + model.maturity_range * (1 - Math.exp(-Math.max(ageForModel, 0) / model.age_half_life));
  const chainMult = 1 + model.chain_step * Math.min(protocol.chains.length, model.chain_cap);
  const scaleMult = Math.min(1, Math.max(model.scale_floor, Math.pow(protocol.tvl_usd / model.scale_ref, model.scale_exponent)));
  const categoryMult = categoryMultiple(protocol);
  const base = protocol.tvl_usd * model.base_multiple;
  const implied = Math.max(1, Math.round(base * categoryMult * growthMult * chainMult * maturityMult * scaleMult));
  return { implied, categoryMult, growthPct, growthMult, chainMult, maturityMult, scaleMult, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The headline sentence's figures: how many watchlist slugs, how many rows, how many live protocols. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but the
  // board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: pre-token protocols below the watchlist floor, by TVL, capped. Never a replacement
  // for a watchlist row: a chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, model);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      base_multiple: model.base_multiple,
      category_multiple: round4(s.categoryMult),
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      chain_multiplier: round4(s.chainMult),
      maturity_multiplier: round4(s.maturityMult),
      scale_multiplier: round4(s.scaleMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** One category's three farm actions: the core position, a second qualifying action, and the weekly habit. */
interface CategoryPlan {
  core: string;
  second: string;
  weekly: string;
}

/**
 * The category's farm plan, keyed only on the snapshot's category string and the protocol's own
 * figures — never on a name. Each plan names the concrete action, the capital and the chain.
 */
function planFor(p: SnapshotProtocol, capital: number, chain: string): CategoryPlan {
  const c = (p.category ?? '').toLowerCase();
  const n = p.name;
  const usd = `$${capital}`;
  if (c.includes('curator')) return {
    core: `Deposit ${usd} of USDC into a ${n} vault on ${chain} and keep the vault shares.`,
    second: `Deposit a second ${usd} into a different ${n} vault strategy on ${chain} so two vaults hold your name.`,
    weekly: `Check the vault's allocation and vote on any curator proposal that week.`,
  };
  if (c.includes('allocator')) return {
    core: `Allocate ${usd} of USDC through ${n} on ${chain} and hold the allocation receipt.`,
    second: `Allocate a second ${usd} to a different ${n} strategy on ${chain} to widen the footprint.`,
    weekly: `Review the allocator's new strategies and move a small slice into the newest one.`,
  };
  if (c.includes('rwa')) return {
    core: `Mint ${usd} of ${n}'s yield-bearing tokenized asset on ${chain} and hold it in your wallet.`,
    second: `Buy a second ${usd} tranche of a different ${n} asset on ${chain} to diversify the holding.`,
    weekly: `Check the yield accrued on the tokenized asset and record the payout.`,
  };
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return {
    core: `Supply ${usd} of USDC to ${n} on ${chain}, then borrow $20 against it and repay the borrow within a week.`,
    second: `Supply a second ${usd} of a different asset to ${n} on ${chain} as collateral.`,
    weekly: `Top up the supply or repay a little interest so the position stays active.`,
  };
  if (c.includes('dex')) return {
    core: `Provide ${usd} of liquidity to ${n}'s main pool on ${chain} and keep the LP position open.`,
    second: `Add ${usd} of liquidity to a second ${n} pool on ${chain} with a different pair.`,
    weekly: `Collect the pool fees and rebalance the range if the price has drifted.`,
  };
  if (c.includes('yield')) return {
    core: `Deposit ${usd} of USDC into ${n}'s yield vault on ${chain} and keep the vault shares.`,
    second: `Stake the vault receipt token in ${n}'s rewards contract on ${chain} for the extra yield.`,
    weekly: `Harvest the vault yield and compound it back into the same vault.`,
  };
  if (c.includes('basis')) return {
    core: `Deposit ${usd} of USDC into ${n}'s basis vault on ${chain} and hold the vault position.`,
    second: `Open a second ${usd} hedged position through ${n} on ${chain} at a different funding rate.`,
    weekly: `Check the funding rate and roll the hedge when the rate turns against you.`,
  };
  if (c === 'chain' || c.includes('chain') && !c.includes('bridge')) return {
    core: `Bridge ${usd} of USDC to ${n} and stake half of it with a validator on the chain.`,
    second: `Use the other half to pay for one transaction in ${n}'s own app, such as a swap or a mint.`,
    weekly: `Make one on-chain transaction on ${n} and keep the validator stake delegated.`,
  };
  if (c.includes('restak') || c.includes('staking')) return {
    core: `Stake ${usd} of the chain's staking asset through ${n} on ${chain} and keep the receipt token.`,
    second: `Restake the receipt token through ${n} on ${chain} into a second operator.`,
    weekly: `Check the staking rewards and restake the yield you earned.`,
  };
  if (c.includes('perpetual') || c.includes('derivative')) return {
    core: `Deposit ${usd} of USDC as margin on ${n} and open one small hedged perpetual position.`,
    second: `Open a second small position in a different market on ${n} to spread the volume.`,
    weekly: `Close and reopen one position so the week's volume stays fresh.`,
  };
  if (c.includes('bridge')) return {
    core: `Bridge ${usd} of USDC to ${chain} through ${n} and use the bridged funds in its app.`,
    second: `Bridge ${usd} back through ${n} on a different route the protocol offers.`,
    weekly: `Bridge a small amount through ${n} and use it in the destination app.`,
  };
  if (c.includes('insurance')) return {
    core: `Buy ${usd} of cover from ${n} on ${chain} and keep the policy active.`,
    second: `Buy a second ${usd} policy from ${n} covering a different protocol on ${chain}.`,
    weekly: `Check the policy's status and renew it before it lapses.`,
  };
  if (c.includes('payment')) return {
    core: `Fund ${usd} into your ${n} account on ${chain} and make one payment through it.`,
    second: `Set up a second recurring payment of $10 through ${n} on ${chain}.`,
    weekly: `Make one payment through ${n} and keep the account funded.`,
  };
  if (c.includes('stable')) return {
    core: `Mint or deposit ${usd} of the stable asset through ${n} on ${chain} and hold it.`,
    second: `Provide ${usd} of the stable asset as liquidity in a ${n} pool on ${chain}.`,
    weekly: `Check the peg and the yield, and top up the stable position.`,
  };
  if (c.includes('prediction')) return {
    core: `Fund ${usd} and place one market position on ${n} in a market you follow.`,
    second: `Place a second $10 position on a different ${n} market.`,
    weekly: `Settle one market and place a fresh position on ${n}.`,
  };
  if (c.includes('governance')) return {
    core: `Lock ${usd} of the governance asset through ${n} on ${chain} and cast one vote.`,
    second: `Delegate part of the locked position to a second delegate on ${n}.`,
    weekly: `Vote on any live ${n} proposal and keep the lock active.`,
  };
  if (c.includes('leveraged farm')) return {
    core: `Open a ${usd} leveraged farming position on ${n} on ${chain} at 2x and keep it open.`,
    second: `Open a second ${usd} leveraged position in a different ${n} farm on ${chain}.`,
    weekly: `Check the health factor and add collateral if it drops below 1.5x.`,
  };
  if (c.includes('liquidity manager')) return {
    core: `Deposit ${usd} of USDC into ${n}'s managed range on ${chain} and keep the position.`,
    second: `Deposit a second ${usd} into a different ${n} managed range on ${chain}.`,
    weekly: `Check the range's rebalance and collect the earned fees.`,
  };
  return {
    core: `Deposit ${usd} of USDC into ${n} on ${chain} and keep the position open.`,
    second: `Make a second ${usd} deposit into a different ${n} feature on ${chain}.`,
    weekly: `Use one ${n} feature each week, such as a deposit, a swap or a vote.`,
  };
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (category, chains, TVL, age), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const plan = planFor(p, capital, chain);
  const gas = capital >= 150 ? 8 : 4;
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: plan.core,
      cost: `$${capital} of capital and about $${gas} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: plan.second,
      cost: `$${capital} of capital and about $${gas} of gas`,
      time: '15 minutes',
    },
    {
      text: plan.weekly,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital * 2} stays in the positions`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open ${p.name}'s own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan carried over from board.json. */
export function radarRow(row: BoardRow, watchlist: Set<string>): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    growth_multiplier: row.model.growth_multiplier,
    chain_multiplier: row.model.chain_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    scale_multiplier: row.model.scale_multiplier,
    category_multiple: row.model.category_multiple,
    watchlist: watchlist.has(row.slug),
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map((r) => radarRow(r, new Set(snapshot.watchlist))),
    live,
  };
  return { board, radar };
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

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}

// ---------------------------------------------------------------- the model, described

/** The six multipliers one board row carries, in the order the model applies them. */
export interface ValueBreakdown {
  base_multiple: number;
  category_multiple: number;
  growth_multiplier: number;
  chain_multiplier: number;
  maturity_multiplier: number;
  scale_multiplier: number;
}

/** A board row's six multipliers, as the dashboard's breakdown shows them. */
export function valueBreakdown(row: BoardRow): ValueBreakdown {
  return {
    base_multiple: row.model.base_multiple,
    category_multiple: row.model.category_multiple,
    growth_multiplier: row.model.growth_multiplier,
    chain_multiplier: row.model.chain_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    scale_multiplier: row.model.scale_multiplier,
  };
}

/** One step of the breakdown chain: the factor applied and the value it leaves behind. */
export interface BreakdownStep {
  label: string;
  factor: number;
  value_usd: number;
}

/**
 * The breakdown chain: the TVL base, then each multiplier in turn, with the running value after
 * every step, so a reader can see how the implied value is reached instead of only the total.
 * The stored multipliers are rounded to four decimals, so the last step's value is the row's own
 * implied value rather than the product of the rounded figures.
 */
export function breakdownChain(row: BoardRow): BreakdownStep[] {
  const b = valueBreakdown(row);
  const steps: BreakdownStep[] = [{ label: 'TVL base', factor: b.base_multiple, value_usd: Math.round(row.tvl_usd * b.base_multiple) }];
  let running = row.tvl_usd * b.base_multiple;
  const apply = (label: string, factor: number): void => {
    running *= factor;
    steps.push({ label, factor, value_usd: Math.round(running) });
  };
  apply('Category', b.category_multiple);
  apply('7d growth', b.growth_multiplier);
  apply('Chain breadth', b.chain_multiplier);
  apply('Maturity', b.maturity_multiplier);
  apply('Scale', b.scale_multiplier);
  steps[steps.length - 1]!.value_usd = row.implied_value_usd;
  return steps;
}

/** The radar-2 model on one card: what it is, what it scores with, and what it leaves out. */
export interface ModelCard {
  version: string;
  formula: string;
  inputs: string[];
  base_multiple: number;
  category_multiples: number;
  growth_weight: number;
  growth_range: [number, number];
  chain_step: number;
  chain_cap: number;
  maturity_floor: number;
  maturity_range: number;
  age_half_life_days: number;
  unknown_age_days: number;
  scale_reference_usd: number;
  scale_exponent: number;
  scale_floor: number;
  early_rows: number;
  live_rows: number;
  excludes: string[];
}

/** The model card for `model`: the constants, the formula and the scope, in one object. */
export function modelCard(model: ModelConstants = MODEL): ModelCard {
  return {
    version: MODEL_VERSION,
    formula: 'implied = round(tvl_usd x base_multiple x category x growth x chains x maturity x scale)',
    inputs: ['tvl_usd', 'change_7d', 'chains', 'listed_at', 'category'],
    base_multiple: model.base_multiple,
    category_multiples: Object.keys(CATEGORY_MULTIPLES).length,
    growth_weight: model.growth_weight,
    growth_range: [model.growth_floor, model.growth_cap],
    chain_step: model.chain_step,
    chain_cap: model.chain_cap,
    maturity_floor: model.maturity_floor,
    maturity_range: model.maturity_range,
    age_half_life_days: model.age_half_life,
    unknown_age_days: model.unknown_age_days,
    scale_reference_usd: model.scale_ref,
    scale_exponent: model.scale_exponent,
    scale_floor: model.scale_floor,
    early_rows: EARLY_ROWS,
    live_rows: LIVE_ROWS,
    excludes: ['protocol names', 'live-token market caps', 'anything outside the snapshot'],
  };
}

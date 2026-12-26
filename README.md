[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/vladdimiryourex/makefun-botarena-20261222/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/vladdimiryourex/makefun-botarena-20261222/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

# botarena

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

**BotArena** is a replayable duel arena for autonomous bots. Twenty-four
deterministic strategies — volume sprinters, margin royalty, forecast
oracles, bankroll admirals, chaos glitches, expected-value auditors,
front-loaded infernos, late avalanches, size specialists, trap-and-strike
vipers, Kelly sovereigns and contrarian brokers — fight sealed-bid duels
over delivery orders in a broadcast championship arena with robot
fighters, a giant scorebug, capacity gauges, momentum and capacity
curves, and a commentary wire.

- **24 bots · 276 pairings × 2 seat orders = 552 league duels · 33,120 league orders**
- **6 arena circuits** (seeded 8-bot pools, 168 circuit duels), **4 divisions**,
  a **16-bot championship playoff** (15 matches), Elo ratings walked through
  every fixture, and computed season awards
- 30 orders per duel, played twice with the seats swapped (60 rounds)
- 24 capacity per bot · cost 3 points per unit · lowest valid bid wins · tie → Seat A
- 7 screens: Arena, Replay (with full-duel analytics), Leaderboard, Season,
  Version Lab, 24 Bots, Developer
- Every duel replays bit-for-bit from its seed, with a 12-hex-digit
  duel-log hash shown on the Arena and Replay screens
- League season table with form streaks and a 24×24 head-to-head matrix
  heatmap; version comparison lists every order where the result changed
- Static files only: no build step, no network requests, no assets

## Run it

Open `game/index.html` directly in desktop Chrome, or serve it:

```sh
node serve.ts
# open http://localhost:8080
```

Hand in / rebuild the dossier (writes `game/`, `screenshots/` and
`dossier.json` to `$MAKEFUN_OUTPUT_DIR` or `/output`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## The discipline

A duel is exactly 30 delivery orders. Each order needs 1–5 capacity
units and pays at most 8–28 points (its price ceiling). Each bot starts
every leg with 24 capacity. On every order both bots see the order size,
the ceiling and their own remaining capacity, then submit one hidden
integer bid or pass. A bid is valid only above cost (3 points per unit),
not above the ceiling, with enough capacity left. The lowest valid bid
wins; equal bids go to fixed Seat A priority. The winner spends the
capacity and earns its own bid minus cost. The same 30 orders are then
played again with the seats swapped; the higher total wins, equal totals
draw. The league runs every pair in both seat orders: 3 points per win,
1 per draw.

## Bot interface

A bot is a JavaScript function that receives the visible state and
returns an integer bid, or `null` to pass:

```js
function myBot(state) {
  // state.order        { size: 1..5, ceiling: 8..28 }
  // state.cost         3 * size (a bid must be ABOVE this)
  // state.capacityLeft own remaining capacity (starts at 24)
  // state.orderIndex   0..29;  state.ordersLeft includes this order
  // state.leg          1 | 2;  state.seat "A" (tie priority) | "B"
  // state.score / state.opponentScore   running duel totals
  // state.history      revealed orders this leg, own point of view:
  //                    [{ size, ceiling, myBid, oppBid,
  //                       winner: "me" | "opp" | "none", profit }]
  // state.random       deterministic [0,1) derived from the duel seed
  // state.seed         the duel seed (string)
  if (state.order.size > state.capacityLeft) return null;
  const density = (state.order.ceiling - state.cost) / state.order.size;
  if (density < 1.2) return null; // pass thin orders
  return state.cost + 2;          // snipe the rich ones
}
```

Keep bots deterministic: use `state.random` instead of `Math.random()`,
or the duel will not replay from its seed.

## Add a bot

- **In the app:** open the Developer screen, paste a bot function, name
  it, and register it — it immediately joins the Arena selects and can
  duel any built-in bot. The same screen exports and imports full duel
  logs as JSON (`botarena-duel/1`, hash-verified on import).
- **In the source:** add an entry to the `BOTS` array in
  `game/src/bots.js` with `id`, `name`, `title`, `archetype`, `color`,
  `color2`, `motto`, `strategy`, `stats`
  (`aggression`/`margin`/`patience`/`adaptivity`, 0–100), a `robot`
  look (`antenna`, `eyes`, `emblem`) and your `bid(state)` function.
  The league, bracket, matrix and gallery pick it up automatically.

## Determinism

The order sequence, every bot's random stream, league fixture seeds and
bracket seeds all derive from the duel/season seed. Same seed + same
bots always produce the identical duel log; its short hash is displayed
next to the seed so any replay can be verified at a glance.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>

---

<sub>Entered on [make.fun](https://make.fun/?ref=a9z0pppy&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>

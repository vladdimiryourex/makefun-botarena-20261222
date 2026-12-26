// BotArena — the twenty-four built-in bots (v3 championship roster).
//
// Every bot is a plain function: it receives the visible state of one
// order and returns an integer bid, or null to pass. The state is exactly
// what the discipline allows a bot to see: the order (size + price
// ceiling), its own remaining capacity, its seat and leg, the public
// history of already-revealed orders in this leg, the running score, and
// a deterministic random number in [0,1) derived from the duel seed, so
// even the "random" bot replays bit-for-bit.
//
// A bid only counts when it is an integer above cost (3 points per
// capacity unit), not above the ceiling, and the bot still holds enough
// capacity for the order. The engine enforces that; the helpers below
// keep the built-in bots inside the rules by construction.
(function (root) {
  'use strict';

  // Clamp a desired bid into the legal window, or pass when the window is
  // empty (ceiling at or below cost + minimum profit) or capacity is short.
  function legal(state, target, minProfit) {
    var cost = state.cost;
    var floor = cost + (minProfit == null ? 1 : minProfit);
    if (state.order.size > state.capacityLeft) return null;
    if (floor > state.order.ceiling) return null;
    var bid = Math.round(target);
    if (bid < floor) bid = floor;
    if (bid > state.order.ceiling) bid = state.order.ceiling;
    return bid;
  }

  // Profit density of the order at the ceiling: points of headroom per
  // capacity unit. The single most useful number in this discipline.
  function density(state) {
    return (state.order.ceiling - state.cost) / state.order.size;
  }

  // Capacity the opponent must have left, derived from public history:
  // every order the opponent won spent its size from their 24.
  function oppCapacityLeft(state) {
    var spent = 0;
    for (var i = 0; i < state.history.length; i++) {
      if (state.history[i].winner === 'opp') spent += state.history[i].size;
    }
    return 24 - spent;
  }

  // Orders the opponent has won / lost recently, for adaptive bots.
  function recent(state, n) {
    return state.history.slice(-n);
  }
  function oppWins(state, n) {
    return recent(state, n).filter(function (h) { return h.winner === 'opp'; }).length;
  }
  function myWins(state, n) {
    return recent(state, n).filter(function (h) { return h.winner === 'me'; }).length;
  }
  // The opponent's revealed bids, oldest first, passes removed.
  function oppBids(state) {
    var out = [];
    for (var i = 0; i < state.history.length; i++) {
      if (state.history[i].oppBid != null) out.push(state.history[i]);
    }
    return out;
  }

  var BOTS = [
    {
      id: 'sprint', name: 'SPRINT-9', title: 'The Volume Runner',
      archetype: 'Volume', color: '#ffd23f', color2: '#ff7b00',
      motto: 'Win the order. Margin is a rumor.',
      strategy: 'Bids cost+1 on every order it can carry. Wins almost everything early, ' +
        'burns all 24 capacity fast, then watches the rich orders go by.',
      stats: { aggression: 98, margin: 8, patience: 5, adaptivity: 10 },
      robot: { antenna: 'spike', eyes: 'visor', emblem: 'bolt' },
      bid: function (state) {
        if (state.order.size >= 5 && density(state) < 1.2) return null; // even Sprint skips a brick
        if (state.order.size >= 4 && density(state) < 0.9) return null;
        // Volume first, but rich orders still pay Sprint a second point.
        return legal(state, state.cost + (density(state) >= 1.8 ? 2 : 1), 1);
      }
    },
    {
      id: 'marge', name: 'MARGE ROYALE', title: 'The Margin Duchess',
      archetype: 'Margin', color: '#ff5d8f', color2: '#b5179e',
      motto: 'A cheap win is a slow loss.',
      strategy: 'Bids just under the ceiling and only when the profit per unit is fat. ' +
        'Loses most contested orders, feasts on the ones nobody else can carry.',
      stats: { aggression: 25, margin: 97, patience: 80, adaptivity: 30 },
      robot: { antenna: 'halo', eyes: 'twin', emblem: 'coin' },
      bid: function (state) {
        if (density(state) < 2.3) return null;
        return legal(state, state.order.ceiling - 2, 3);
      }
    },
    {
      id: 'taktik', name: 'TAKTIK', title: 'The Pacing Engine',
      archetype: 'Adaptive pacing', color: '#2ee6a8', color2: '#0a9396',
      motto: 'Capacity is a budget, not a trophy.',
      strategy: 'Paces its 24 capacity across the orders left: bids lean when capacity is ' +
        'plentiful relative to the remaining schedule, dear when it runs scarce, and ' +
        'dumps at cost+1 when capacity would otherwise expire unused.',
      stats: { aggression: 62, margin: 64, patience: 58, adaptivity: 92 },
      robot: { antenna: 'dish', eyes: 'visor', emblem: 'gear' },
      bid: function (state) {
        var ordersLeft = state.ordersLeft; // including this order
        // Average size still to come is ~3; capacity per remaining order
        // tells us how scarce our carrying power is.
        var scarcity = state.capacityLeft / Math.max(1, ordersLeft * 1.6);
        var d = density(state);
        if (ordersLeft <= 4 && state.capacityLeft >= state.order.size) {
          return legal(state, state.cost + 1, 1); // use it or lose it
        }
        if (d < 0.7 && scarcity < 1.4) return null; // thin order, save the hull
        var share = 0.34 + 0.44 * Math.min(1, scarcity); // fraction of headroom to concede
        var target = state.cost + Math.max(1, Math.round((state.order.ceiling - state.cost) * (1 - share)));
        return legal(state, target, 1);
      }
    },
    {
      id: 'zufall', name: 'ZUFALL-FIX', title: 'The Seeded Dice',
      archetype: 'Seeded random', color: '#c77dff', color2: '#5a189a',
      motto: 'Random, but the same random every replay.',
      strategy: 'Draws its bid from a pseudo-random stream seeded by the duel seed, ' +
        'order and leg. Chaotic to face, perfectly reproducible to replay.',
      stats: { aggression: 55, margin: 50, patience: 40, adaptivity: 5 },
      robot: { antenna: 'ears', eyes: 'cyclops', emblem: 'dice' },
      bid: function (state) {
        if (state.random < 0.12) return null; // occasional theatrical pass
        var span = state.order.ceiling - state.cost - 1;
        if (span < 0) return null;
        return legal(state, state.cost + 1 + Math.floor(state.random * (span + 1) * 0.62), 1);
      }
    },
    {
      id: 'vex', name: 'VEX SNIPER', title: 'The Density Sniper',
      archetype: 'Sniper', color: '#ef476f', color2: '#9d0208',
      motto: 'One clean shot per rich order.',
      strategy: 'Passes everything except high-density orders, then strikes at cost+2 ' +
        'before anyone can react. Starves against volume bots, rich against margin bots.',
      stats: { aggression: 48, margin: 78, patience: 90, adaptivity: 35 },
      robot: { antenna: 'spike', eyes: 'cyclops', emblem: 'target' },
      bid: function (state) {
        if (density(state) < 1.1) return null;
        return legal(state, state.cost + (density(state) >= 2.0 ? 3 : 2), 2);
      }
    },
    {
      id: 'vault', name: 'VAULT-24', title: 'The Capacity Hoarder',
      archetype: 'Hoarder', color: '#f4a261', color2: '#9c6644',
      motto: 'The last orders pay the patient.',
      strategy: 'Refuses almost everything for two thirds of the leg, keeping all 24 ' +
        'capacity for the endgame, when exhausted rivals can only watch it collect.',
      stats: { aggression: 30, margin: 70, patience: 99, adaptivity: 45 },
      robot: { antenna: 'dish', eyes: 'shades', emblem: 'lock' },
      bid: function (state) {
        var phase = state.orderIndex / 30;
        if (phase < 0.38 && density(state) < 2.0) return null;
        if (phase < 0.75) return legal(state, state.cost + Math.max(2, Math.round(state.order.size * 1.35)), 2);
        return legal(state, state.cost + 1, 1);
      }
    },
    {
      id: 'kronos', name: 'KRONOS', title: 'The Ceiling Hugger',
      archetype: 'Ceiling hugger', color: '#90e0ef', color2: '#0077b6',
      motto: 'Full price, or no deal.',
      strategy: 'Always bids the exact ceiling. Any rival bid beats it, so it only ' +
        'collects orders the opponent cannot carry or dares not touch — at maximum profit.',
      stats: { aggression: 15, margin: 100, patience: 85, adaptivity: 12 },
      robot: { antenna: 'halo', eyes: 'shades', emblem: 'crown' },
      bid: function (state) {
        if (density(state) < 2.5) return null;
        return legal(state, state.order.ceiling, 1);
      }
    },
    {
      id: 'echo', name: 'ECHO-1', title: 'The Undercutter',
      archetype: 'Undercutter', color: '#80ed99', color2: '#22577a',
      motto: 'Whatever you bid, minus one.',
      strategy: 'Learns the opponent\u2019s revealed bid level from history and aims one ' +
        'point under their typical margin. Cold-starts at mid-headroom, sharpens every order.',
      stats: { aggression: 72, margin: 55, patience: 35, adaptivity: 95 },
      robot: { antenna: 'ears', eyes: 'twin', emblem: 'wave' },
      bid: function (state) {
        if (density(state) < 0.85 && state.ordersLeft > 6) return null;
        var seen = oppBids(state);
        if (seen.length < 2) {
          return legal(state, state.cost + Math.max(1, Math.round((state.order.ceiling - state.cost) * 0.45)), 1);
        }
        // Opponent's average profit per unit on revealed bids.
        var sum = 0;
        seen.forEach(function (h) { sum += (h.oppBid - 3 * h.size) / h.size; });
        var oppPerUnit = sum / seen.length;
        var target = state.cost + Math.max(1, Math.round(oppPerUnit * state.order.size) - 2);
        // If they keep passing, raise the price: free money is being left.
        var passes = state.history.filter(function (h) { return h.oppBid == null; }).length;
        if (passes >= 4) target += 2;
        return legal(state, target, 1);
      }
    },
    {
      id: 'lastcall', name: 'LASTCALL', title: 'The Endgame Dumper',
      archetype: 'Endgame dumper', color: '#ffb703', color2: '#fb8500',
      motto: 'Quiet, quiet, then everything at once.',
      strategy: 'Bids for real margin while the leg is young, then from order 22 dumps ' +
        'capacity at cost+1 to convert every remaining unit before the leg ends.',
      stats: { aggression: 58, margin: 60, patience: 66, adaptivity: 52 },
      robot: { antenna: 'spike', eyes: 'twin', emblem: 'bell' },
      bid: function (state) {
        if (state.orderIndex >= 21) return legal(state, state.cost + 1, 1);
        if (density(state) < 1.0) return null;
        return legal(state, state.cost + Math.max(2, Math.round((state.order.ceiling - state.cost) * 0.38)), 2);
      }
    },
    {
      id: 'ratio', name: 'RATIO REX', title: 'The Density Optimizer',
      archetype: 'Value density', color: '#48cae4', color2: '#023e8a',
      motto: 'Profit per unit is the only god.',
      strategy: 'Ranks every order by profit per capacity unit and bids a fixed share ' +
        'of headroom only above its density threshold, tightening as capacity thins.',
      stats: { aggression: 52, margin: 82, patience: 74, adaptivity: 68 },
      robot: { antenna: 'dish', eyes: 'visor', emblem: 'scale' },
      bid: function (state) {
        var threshold = state.capacityLeft > 14 ? 0.85 : state.capacityLeft > 7 ? 1.15 : 1.55;
        if (state.ordersLeft <= 5) threshold = 0.4;
        if (density(state) < threshold) return null;
        return legal(state, state.cost + Math.max(1, Math.round((state.order.ceiling - state.cost) * 0.38)), 1);
      }
    },
    {
      id: 'mirage', name: 'PASS MIRAGE', title: 'The Bluff Specialist',
      archetype: 'Bluff / pass', color: '#f72585', color2: '#7209b7',
      motto: 'The pass is also a bid.',
      strategy: 'Theatrically passes big early orders to look exhausted, then ambushes ' +
        'the mid-leg at cost+1 while the rival is pacing against a ghost.',
      stats: { aggression: 66, margin: 48, patience: 71, adaptivity: 77 },
      robot: { antenna: 'ears', eyes: 'shades', emblem: 'mask' },
      bid: function (state) {
        var i = state.orderIndex;
        if (i < 9 && state.order.size >= 4) return null; // the bluff
        if (i < 6 && density(state) < 2.2) return null;
        if (i >= 9 && i < 20) return legal(state, state.cost + 2, 1); // the ambush
        return legal(state, state.cost + Math.max(1, Math.round((state.order.ceiling - state.cost) * 0.4)), 1);
      }
    },
    {
      id: 'janus', name: 'JANUS', title: 'The Mirror Counter',
      archetype: 'Mirror / counter', color: '#e0aaff', color2: '#3c096c',
      motto: 'I bid your last bid, only better.',
      strategy: 'Mirrors the opponent\u2019s previous revealed margin, shaved by one; ' +
        'escalates after losing streaks and relaxes its price after winning streaks.',
      stats: { aggression: 60, margin: 58, patience: 44, adaptivity: 98 },
      robot: { antenna: 'halo', eyes: 'cyclops', emblem: 'mirror' },
      bid: function (state) {
        var seen = oppBids(state);
        var base;
        if (!seen.length) {
          base = state.cost + Math.max(1, Math.round((state.order.ceiling - state.cost) * 0.5));
        } else {
          var last = seen[seen.length - 1];
          var perUnit = (last.oppBid - 3 * last.size) / last.size;
          base = state.cost + Math.max(1, Math.round(perUnit * state.order.size) - 1);
        }
        if (oppWins(state, 3) >= 3) base -= 2;       // counter-escalate
        if (myWins(state, 3) >= 3) base += 2;        // harvest while ahead
        if (oppCapacityLeft(state) < state.order.size) {
          base = state.order.ceiling;                // rival cannot carry: full price
        }
        return legal(state, base, 1);
      }
    }
    ,
    {
      id: 'oracle', name: 'ORBITAL ORACLE', title: 'The Forecast Engine',
      archetype: 'Forecast reserve', color: '#38bdf8', color2: '#1e3a8a',
      motto: 'I reserve hull for the orders still in orbit.',
      strategy: 'Prices every order against the expected density of the orders still to come: ' +
        'only spends early capacity on above-forecast value, then releases the reserve as the leg closes.',
      stats: { aggression: 52, margin: 82, patience: 91, adaptivity: 76 },
      robot: { antenna: 'halo', eyes: 'cyclops', emblem: 'orbit' },
      bid: function (state) {
        var d = density(state), left = state.ordersLeft;
        var reserve = Math.min(state.capacityLeft, Math.ceil(left * 0.72));
        var forecast = 1.55 + (state.capacityLeft / 24) * 0.35;
        if (left > 8 && d < forecast && state.capacityLeft <= reserve) return null;
        var share = d >= 2.15 ? 0.34 : d >= 1.55 ? 0.52 : 0.72;
        if (left <= 5) share = 0.28;
        return legal(state, state.cost + Math.max(1, Math.round((state.order.ceiling - state.cost) * share)), 1);
      }
    },
    {
      id: 'compound', name: 'CAPTAIN COMPOUND', title: 'The Bankroll Admiral',
      archetype: 'Bankroll pacing', color: '#34d399', color2: '#065f46',
      motto: 'Small edges, compounded sixty times.',
      strategy: 'Targets a fixed profit-per-unit that rises when behind and falls when protecting a lead, ' +
        'so the score gap — not the last order — sets the price.',
      stats: { aggression: 64, margin: 74, patience: 68, adaptivity: 83 },
      robot: { antenna: 'dish', eyes: 'visor', emblem: 'coin' },
      bid: function (state) {
        var gap = state.opponentScore - state.score;
        var perUnit = 1.05 + Math.max(-0.35, Math.min(0.75, gap * 0.035));
        if (state.ordersLeft <= 6 && gap > 0) perUnit -= 0.3;
        if (density(state) < perUnit * 0.72) return null;
        return legal(state, state.cost + Math.max(1, Math.round(perUnit * state.order.size)), 1);
      }
    },
    {
      id: 'glitch', name: 'GLITCH-404', title: 'The Seeded Anomaly',
      archetype: 'Chaos bands', color: '#a3e635', color2: '#365314',
      motto: 'My pattern is that there is no pattern. Seeded, though.',
      strategy: 'Cycles through five seeded bidding bands — snipe, fair, premium, bluff-pass, all-in — ' +
        'so rivals cannot model it, while the seed keeps every glitch replayable.',
      stats: { aggression: 88, margin: 41, patience: 22, adaptivity: 57 },
      robot: { antenna: 'spike', eyes: 'shades', emblem: 'bolt' },
      bid: function (state) {
        var band = Math.floor(state.random * 5);
        var head = state.order.ceiling - state.cost;
        if (band === 3 && density(state) < 1.9) return null;
        var share = [0.22, 0.48, 0.74, 0.3, 0.12][band];
        return legal(state, state.cost + Math.max(1, Math.round(head * share)), 1);
      }
    },
    {
      id: 'ledger', name: 'IRON LEDGER', title: 'The Expected-Value Auditor',
      archetype: 'Expected value', color: '#fbbf24', color2: '#92400e',
      motto: 'Every bid is audited before it is sealed.',
      strategy: 'Estimates win probability from the rival\u2019s revealed bid margins and only bids when ' +
        'expected profit per capacity unit clears a hard audit threshold.',
      stats: { aggression: 47, margin: 88, patience: 85, adaptivity: 71 },
      robot: { antenna: 'ears', eyes: 'twin', emblem: 'scale' },
      bid: function (state) {
        var seen = oppBids(state), rivalMargin = 1.25;
        if (seen.length) {
          var sum = 0;
          seen.forEach(function (h) { sum += (h.oppBid - 3 * h.size) / h.size; });
          rivalMargin = sum / seen.length;
        }
        var mine = Math.max(0.55, rivalMargin - 0.18);
        if (density(state) < mine + 0.45) return null;
        return legal(state, state.cost + Math.max(1, Math.round(mine * state.order.size)), 1);
      }
    },
    {
      id: 'flare', name: 'SOLAR FLARE', title: 'The Early Inferno',
      archetype: 'Front-loaded burst', color: '#fb7185', color2: '#881337',
      motto: 'Win the leg before the rival wakes up.',
      strategy: 'Attacks the first third of every leg at sniper prices to build a score wall, ' +
        'then switches to premium harvesting with whatever hull remains.',
      stats: { aggression: 96, margin: 38, patience: 18, adaptivity: 49 },
      robot: { antenna: 'spike', eyes: 'visor', emblem: 'flame' },
      bid: function (state) {
        var phase = state.orderIndex / 30;
        var share = phase < 0.34 ? 0.2 : phase < 0.7 ? 0.5 : 0.78;
        if (phase >= 0.7 && density(state) < 1.35) return null;
        return legal(state, state.cost + Math.max(1, Math.round((state.order.ceiling - state.cost) * share)), 1);
      }
    },
    {
      id: 'freeze', name: 'DEEP FREEZE', title: 'The Late Avalanche',
      archetype: 'Endgame avalanche', color: '#7dd3fc', color2: '#0c4a6e',
      motto: 'I am quiet until the ice breaks.',
      strategy: 'Passes almost everything early, hoards all 24 capacity, then avalanches the final ' +
        'orders at prices no depleted rival can match.',
      stats: { aggression: 58, margin: 66, patience: 99, adaptivity: 44 },
      robot: { antenna: 'halo', eyes: 'twin', emblem: 'snow' },
      bid: function (state) {
        if (state.orderIndex < 17 && density(state) < 2.45) return null;
        if (state.orderIndex < 22 && density(state) < 1.75) return null;
        var share = state.ordersLeft <= 5 ? 0.16 : 0.34;
        return legal(state, state.cost + Math.max(1, Math.round((state.order.ceiling - state.cost) * share)), 1);
      }
    },
    {
      id: 'pulse', name: 'TWIN PULSE', title: 'The Alternating Heartbeat',
      archetype: 'Alternating tempo', color: '#f472b6', color2: '#831843',
      motto: 'One heartbeat for price, one for pressure.',
      strategy: 'Alternates margin beats and pressure beats, and flips the rhythm whenever the rival ' +
        'wins two in a row, breaking every timing read.',
      stats: { aggression: 73, margin: 63, patience: 51, adaptivity: 88 },
      robot: { antenna: 'ears', eyes: 'cyclops', emblem: 'wave' },
      bid: function (state) {
        var pressure = (state.orderIndex % 2 === 0) !== (oppWins(state, 2) >= 2);
        var share = pressure ? 0.26 : 0.66;
        if (!pressure && density(state) < 1.15) return null;
        return legal(state, state.cost + Math.max(1, Math.round((state.order.ceiling - state.cost) * share)), 1);
      }
    },
    {
      id: 'harbor', name: 'HARBOR MASTER', title: 'The Small-Order Sovereign',
      archetype: 'Small-order specialist', color: '#2dd4bf', color2: '#134e4a',
      motto: 'Every small crate docks in my harbor.',
      strategy: 'Dominates 1–2 unit orders at near-cost prices and refuses heavy cargo, ' +
        'turning capacity efficiency into a relentless drip of profit.',
      stats: { aggression: 81, margin: 57, patience: 62, adaptivity: 39 },
      robot: { antenna: 'dish', eyes: 'twin', emblem: 'anchor' },
      bid: function (state) {
        if (state.order.size >= 4 && density(state) < 2.2) return null;
        var share = state.order.size <= 2 ? 0.18 : 0.55;
        return legal(state, state.cost + Math.max(1, Math.round((state.order.ceiling - state.cost) * share)), 1);
      }
    },
    {
      id: 'titan', name: 'TITAN CRANE', title: 'The Heavy-Lift Monarch',
      archetype: 'Heavy-order specialist', color: '#facc15', color2: '#713f12',
      motto: 'Bring me the five-unit monsters.',
      strategy: 'Ignores light cargo and reserves its hull for 4–5 unit orders, where one win ' +
        'swings the leg and rivals rarely have capacity left to answer.',
      stats: { aggression: 69, margin: 71, patience: 78, adaptivity: 36 },
      robot: { antenna: 'spike', eyes: 'visor', emblem: 'crown' },
      bid: function (state) {
        if (state.order.size <= 2 && density(state) < 2.35) return null;
        var share = state.order.size >= 4 ? 0.24 : 0.58;
        return legal(state, state.cost + Math.max(1, Math.round((state.order.ceiling - state.cost) * share)), 1);
      }
    },
    {
      id: 'viper', name: 'VELVET VIPER', title: 'The Patient Assassin',
      archetype: 'Trap & strike', color: '#c084fc', color2: '#581c87',
      motto: 'I let you feel safe. Then I strike.',
      strategy: 'Bids soft while the rival passes or overpays, then strikes one point under the ' +
        'rival\u2019s last winning margin the moment a rich order appears.',
      stats: { aggression: 84, margin: 69, patience: 73, adaptivity: 92 },
      robot: { antenna: 'ears', eyes: 'shades', emblem: 'mask' },
      bid: function (state) {
        var seen = oppBids(state);
        var lastOppPass = state.history.length && state.history[state.history.length - 1].oppBid == null;
        if (density(state) >= 1.85 && seen.length) {
          var last = seen[seen.length - 1];
          var strike = state.cost + Math.max(1, Math.round(((last.oppBid - 3 * last.size) / last.size) * state.order.size) - 1);
          return legal(state, strike, 1);
        }
        if (lastOppPass) return legal(state, state.order.ceiling, 1);
        if (density(state) < 1.25) return null;
        return legal(state, state.cost + Math.max(1, Math.round((state.order.ceiling - state.cost) * 0.62)), 1);
      }
    },
    {
      id: 'quant', name: 'QUANT QUEEN', title: 'The Kelly Sovereign',
      archetype: 'Kelly sizing', color: '#fda4af', color2: '#9f1239',
      motto: 'Size the bid like the crown depends on it. It does.',
      strategy: 'Kelly-style sizing: stakes capacity in proportion to its estimated edge over the ' +
        'rival\u2019s revealed pricing, scaling aggression with the edge itself.',
      stats: { aggression: 77, margin: 79, patience: 59, adaptivity: 95 },
      robot: { antenna: 'halo', eyes: 'shades', emblem: 'crown' },
      bid: function (state) {
        var seen = oppBids(state), edge = 0.35;
        if (seen.length) {
          var wins = seen.filter(function (h) { return h.winner === 'opp'; }).length;
          edge = Math.max(0.08, Math.min(0.85, 0.62 - wins / seen.length * 0.55 + density(state) * 0.12));
        }
        if (density(state) < 0.85 + edge * 0.5) return null;
        var share = Math.max(0.14, 0.72 - edge * 0.62);
        return legal(state, state.cost + Math.max(1, Math.round((state.order.ceiling - state.cost) * share)), 1);
      }
    },
    {
      id: 'night', name: 'NIGHT MARKET', title: 'The Contrarian Broker',
      archetype: 'Contrarian value', color: '#818cf8', color2: '#312e81',
      motto: 'When the arena zigs, I invoice the zag.',
      strategy: 'Buys the orders everyone else passes and passes the glamorous ones, ' +
        'harvesting uncontested ceilings at full price in the dark.',
      stats: { aggression: 61, margin: 84, patience: 80, adaptivity: 67 },
      robot: { antenna: 'dish', eyes: 'cyclops', emblem: 'bell' },
      bid: function (state) {
        var d = density(state);
        var last = state.history[state.history.length - 1];
        if (last && last.oppBid == null) return legal(state, state.order.ceiling, 1);
        if (d >= 2.3) return null;
        var share = d < 1.15 ? 0.82 : 0.55;
        return legal(state, state.cost + Math.max(1, Math.round((state.order.ceiling - state.cost) * share)), 1);
      }
    }
  ];

  function botById(id) {
    for (var i = 0; i < BOTS.length; i++) if (BOTS[i].id === id) return BOTS[i];
    return null;
  }

  root.BotArenaBots = { BOTS: BOTS, botById: botById, helpers: { legal: legal, density: density, oppCapacityLeft: oppCapacityLeft } };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.BotArenaBots;
})(typeof window !== 'undefined' ? window : globalThis);

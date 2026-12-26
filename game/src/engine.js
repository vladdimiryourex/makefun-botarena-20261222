// BotArena — deterministic duel engine.
//
// The discipline: sealed-bid delivery orders.
//   * A duel is exactly 30 orders. Each order needs 1..5 capacity units
//     and pays at most 8..28 points (its price ceiling).
//   * Each bot starts every leg with 24 capacity units.
//   * Both bots see the order size, the ceiling and their own remaining
//     capacity, then submit one hidden integer bid or pass.
//   * A bid is valid only above cost (3 points per unit), not above the
//     ceiling, with enough capacity left. Lowest valid bid wins; equal
//     bids go to the fixed seat priority (Seat A).
//   * The winner spends the capacity and earns its own bid minus cost.
//   * The same 30 orders are played twice with the seats swapped.
//     Higher total score wins the duel; equal totals are a draw.
//
// Everything derives from the seed: order sequence, per-bot random
// streams, league fixtures, bracket seeds. Same seed + same bots always
// produce the identical duel log, whose short hash is shown on screen.
(function (root) {
  'use strict';
  var Bots = root.BotArenaBots;

  var RULES = {
    ordersPerDuel: 30,
    legs: 2,
    startCapacity: 24,
    costPerUnit: 3,
    minSize: 1,
    maxSize: 5,
    minCeiling: 8,
    maxCeiling: 28,
    seatPriority: 'A'
  };

  // ---- deterministic randomness -------------------------------------------
  // xmur3-style string hash -> mulberry32 stream. Small, fast, stable
  // across browsers and Node, which is all replay determinism needs.
  function hashSeed(str) {
    var h = 1779033703 ^ str.length;
    for (var i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  }
  function rngFrom(str) {
    var a = hashSeed(String(str));
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // One deterministic random value for a bot on one order of one leg.
  function botRandom(seed, botId, leg, orderIndex) {
    return rngFrom(seed + '|bot|' + botId + '|leg' + leg + '|order' + orderIndex)();
  }

  // ---- order sequence ------------------------------------------------------
  // Size 1..5 (weighted toward the middle), ceiling inside 8..28 and
  // always at least cost+1 so a legal bid exists; the headroom varies so
  // profit density — the real decision — varies order to order.
  function ordersForSeed(seed) {
    var rand = rngFrom(seed + '|orders');
    var orders = [];
    for (var i = 0; i < RULES.ordersPerDuel; i++) {
      var r = rand();
      var size = r < 0.16 ? 1 : r < 0.40 ? 2 : r < 0.66 ? 3 : r < 0.86 ? 4 : 5;
      var cost = size * RULES.costPerUnit;
      // Headroom scales with size: profit density lands between roughly
      // 0.7 and 2.7 points per unit, so no single tiny order is a jackpot
      // and the decision is always density versus capacity.
      var density = 0.7 + rand() * 2.0;
      var ceiling = Math.round(cost + size * density);
      ceiling = Math.max(RULES.minCeiling, Math.min(RULES.maxCeiling, ceiling));
      if (ceiling <= cost) ceiling = cost + 1;
      orders.push({ index: i, size: size, ceiling: ceiling, cost: cost });
    }
    return orders;
  }

  // ---- bid validation -------------------------------------------------------
  function judgeBid(raw, order, capacityLeft) {
    if (raw == null) return { bid: null, valid: false, reason: 'pass' };
    if (typeof raw !== 'number' || !isFinite(raw) || Math.floor(raw) !== raw) {
      return { bid: null, valid: false, reason: 'not an integer bid' };
    }
    if (order.size > capacityLeft) return { bid: raw, valid: false, reason: 'not enough capacity' };
    if (raw <= order.cost) return { bid: raw, valid: false, reason: 'at or below cost ' + order.cost };
    if (raw > order.ceiling) return { bid: raw, valid: false, reason: 'above ceiling ' + order.ceiling };
    return { bid: raw, valid: true, reason: 'valid' };
  }

  function whyText(round, nameA, nameB) {
    var a = round.seatA, b = round.seatB;
    if (!a.valid && !b.valid) {
      return 'No winner: ' + nameA + ' ' + a.reason + ', ' + nameB + ' ' + b.reason + '. Capacity stays in the hull.';
    }
    if (a.valid && !b.valid) return nameA + ' takes it unopposed at ' + a.bid + ' (' + nameB + ': ' + b.reason + '), profit +' + round.profit + '.';
    if (!a.valid && b.valid) return nameB + ' takes it unopposed at ' + b.bid + ' (' + nameA + ': ' + a.reason + '), profit +' + round.profit + '.';
    if (a.bid === b.bid) {
      return 'Dead heat at ' + a.bid + ' — fixed Seat A priority gives the order to ' + nameA + ', profit +' + round.profit + '.';
    }
    var winner = a.bid < b.bid ? nameA : nameB;
    var winBid = Math.min(a.bid, b.bid), loseBid = Math.max(a.bid, b.bid);
    return winner + ' underbids ' + loseBid + ' with ' + winBid + ' (gap ' + (loseBid - winBid) + ') and banks +' + round.profit + ' profit.';
  }

  // ---- one leg ---------------------------------------------------------------
  // seatA/seatB are bot objects. History handed to each bot is from that
  // bot's own point of view, revealed orders only.
  function playLeg(seed, leg, orders, seatABot, seatBBot) {
    var cap = { A: RULES.startCapacity, B: RULES.startCapacity };
    var score = { A: 0, B: 0 };
    var rounds = [];
    var historyFor = { A: [], B: [] };

    orders.forEach(function (order, i) {
      function stateFor(seat, bot) {
        return {
          seed: seed, leg: leg, seat: seat,
          orderIndex: i, ordersLeft: RULES.ordersPerDuel - i,
          order: { size: order.size, ceiling: order.ceiling },
          cost: order.cost,
          capacityLeft: cap[seat],
          score: score[seat],
          opponentScore: score[seat === 'A' ? 'B' : 'A'],
          history: historyFor[seat].slice(),
          random: botRandom(seed, bot.id, leg, i),
          rules: RULES
        };
      }
      var rawA = safeBid(seatABot, stateFor('A', seatABot));
      var rawB = safeBid(seatBBot, stateFor('B', seatBBot));
      var ja = judgeBid(rawA, order, cap.A);
      var jb = judgeBid(rawB, order, cap.B);

      var winnerSeat = null;
      if (ja.valid && jb.valid) winnerSeat = ja.bid <= jb.bid ? 'A' : 'B'; // tie -> Seat A
      else if (ja.valid) winnerSeat = 'A';
      else if (jb.valid) winnerSeat = 'B';

      var profit = 0;
      if (winnerSeat) {
        var winBid = winnerSeat === 'A' ? ja.bid : jb.bid;
        profit = winBid - order.cost;
        cap[winnerSeat] -= order.size;
        score[winnerSeat] += profit;
      }

      var round = {
        leg: leg, index: i, size: order.size, ceiling: order.ceiling, cost: order.cost,
        seatA: { bot: seatABot.id, bid: ja.bid, valid: ja.valid, reason: ja.reason },
        seatB: { bot: seatBBot.id, bid: jb.bid, valid: jb.valid, reason: jb.reason },
        winnerSeat: winnerSeat,
        winnerBot: winnerSeat === 'A' ? seatABot.id : winnerSeat === 'B' ? seatBBot.id : null,
        profit: profit,
        capacityAfter: { A: cap.A, B: cap.B },
        scoreAfter: { A: score.A, B: score.B }
      };
      round.why = whyText(round, seatABot.name, seatBBot.name);
      rounds.push(round);

      historyFor.A.push({ size: order.size, ceiling: order.ceiling, myBid: ja.bid, oppBid: jb.bid, winner: winnerSeat === 'A' ? 'me' : winnerSeat === 'B' ? 'opp' : 'none', profit: winnerSeat === 'A' ? profit : 0 });
      historyFor.B.push({ size: order.size, ceiling: order.ceiling, myBid: jb.bid, oppBid: ja.bid, winner: winnerSeat === 'B' ? 'me' : winnerSeat === 'A' ? 'opp' : 'none', profit: winnerSeat === 'B' ? profit : 0 });
    });

    return {
      leg: leg, seatA: seatABot.id, seatB: seatBBot.id,
      rounds: rounds, score: score, capacityLeft: cap
    };
  }

  function safeBid(bot, state) {
    try {
      var v = bot.bid(state);
      return v == null ? null : v;
    } catch (err) {
      return null; // a crashing custom bot passes; the duel never breaks
    }
  }

  // ---- duel log hash ----------------------------------------------------------
  function canonical(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
    return '{' + Object.keys(value).sort().map(function (k) {
      return JSON.stringify(k) + ':' + canonical(value[k]);
    }).join(',') + '}';
  }
  function logHash(log) {
    var copy = {};
    Object.keys(log).forEach(function (k) { if (k !== 'hash') copy[k] = log[k]; });
    var s = canonical(copy);
    var h1 = 0x811c9dc5, h2 = 0x01000193;
    for (var i = 0; i < s.length; i++) {
      h1 = Math.imul(h1 ^ s.charCodeAt(i), 0x01000193);
      h2 = Math.imul(h2 + s.charCodeAt(i), 0x85ebca6b) ^ (h2 >>> 13);
    }
    function hex(h) { return ('0000000' + (h >>> 0).toString(16)).slice(-8); }
    return (hex(h1) + hex(h2)).slice(0, 12);
  }

  // ---- a full duel: two legs, seats swapped -----------------------------------
  function runDuel(botA, botB, seed) {
    seed = String(seed);
    var orders = ordersForSeed(seed);
    var leg1 = playLeg(seed, 1, orders, botA, botB);
    var leg2 = playLeg(seed, 2, orders, botB, botA); // seats swapped
    var totalA = leg1.score.A + leg2.score.B;
    var totalB = leg1.score.B + leg2.score.A;
    var log = {
      format: 'botarena-duel/1',
      seed: seed,
      botA: botA.id, botB: botB.id,
      botAName: botA.name, botBName: botB.name,
      rules: RULES,
      orders: orders,
      legs: [leg1, leg2],
      totals: { A: totalA, B: totalB },
      winner: totalA > totalB ? botA.id : totalB > totalA ? botB.id : null,
      result: totalA > totalB ? 'A' : totalB > totalA ? 'B' : 'draw'
    };
    log.hash = logHash(log);
    return log;
  }

  // Flattened 60-round view with running duel totals (botA perspective),
  // used by the arena stepper, replay and analytics.
  function flatten(log) {
    var rows = [];
    var runA = 0, runB = 0;
    log.legs.forEach(function (leg) {
      leg.rounds.forEach(function (r) {
        var aIsSeatA = leg.seatA === log.botA;
        var bidA = aIsSeatA ? r.seatA : r.seatB;
        var bidB = aIsSeatA ? r.seatB : r.seatA;
        if (r.winnerBot === log.botA) runA += r.profit;
        if (r.winnerBot === log.botB) runB += r.profit;
        rows.push({
          step: rows.length, leg: leg.leg, index: r.index,
          size: r.size, ceiling: r.ceiling, cost: r.cost,
          bidA: bidA, bidB: bidB,
          seatOfA: aIsSeatA ? 'A' : 'B',
          winnerBot: r.winnerBot, winnerSeat: r.winnerSeat, profit: r.profit,
          capA: aIsSeatA ? r.capacityAfter.A : r.capacityAfter.B,
          capB: aIsSeatA ? r.capacityAfter.B : r.capacityAfter.A,
          legScoreA: aIsSeatA ? r.scoreAfter.A : r.scoreAfter.B,
          legScoreB: aIsSeatA ? r.scoreAfter.B : r.scoreAfter.A,
          runA: runA, runB: runB, why: r.why
        });
      });
    });
    return rows;
  }

  // ---- league: round-robin, each pair in both seat orders ---------------------
  // 24 bots -> 276 pairings x 2 seat orders = 552 duels, 33,120 orders.
  // League points: 3 per win, 1 per draw. Fixture seeds derive from the
  // season seed, so the whole table replays from one number.
  function runLeague(seed, bots) {
    bots = bots || Bots.BOTS;
    seed = String(seed);
    var table = {};
    bots.forEach(function (b) {
      table[b.id] = { bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0, scoreAgainst: 0, form: [] };
    });
    var fixtures = [];
    var matrix = {}; // matrix[x][y] = league points x took from y (both duels)
    bots.forEach(function (b) { matrix[b.id] = {}; bots.forEach(function (o) { matrix[b.id][o.id] = null; }); });

    for (var i = 0; i < bots.length; i++) {
      for (var j = 0; j < bots.length; j++) {
        if (i === j) continue;
        var home = bots[i], away = bots[j];
        var fixtureSeed = seed + '|league|' + home.id + '-vs-' + away.id;
        var log = runDuel(home, away, fixtureSeed);
        fixtures.push({ home: home.id, away: away.id, seed: fixtureSeed, totals: log.totals, winner: log.winner, hash: log.hash });
        var th = table[home.id], ta = table[away.id];
        th.played++; ta.played++;
        th.scoreFor += log.totals.A; th.scoreAgainst += log.totals.B;
        ta.scoreFor += log.totals.B; ta.scoreAgainst += log.totals.A;
        if (log.result === 'A') { th.wins++; ta.losses++; th.points += 3; th.form.push('W'); ta.form.push('L'); }
        else if (log.result === 'B') { ta.wins++; th.losses++; ta.points += 3; ta.form.push('W'); th.form.push('L'); }
        else { th.draws++; ta.draws++; th.points += 1; ta.points += 1; th.form.push('D'); ta.form.push('D'); }
        matrix[home.id][away.id] = (matrix[home.id][away.id] || 0) + (log.result === 'A' ? 3 : log.result === 'draw' ? 1 : 0);
        matrix[away.id][home.id] = (matrix[away.id][home.id] || 0) + (log.result === 'B' ? 3 : log.result === 'draw' ? 1 : 0);
      }
    }
    var rows = bots.map(function (b) {
      var t = table[b.id];
      t.avgScore = t.played ? t.scoreFor / t.played : 0;
      t.diff = t.scoreFor - t.scoreAgainst;
      t.form = t.form.slice(-5);
      return t;
    }).sort(function (x, y) {
      return y.points - x.points || y.diff - x.diff || y.scoreFor - x.scoreFor || (x.bot.id < y.bot.id ? -1 : 1);
    });
    rows.forEach(function (r, idx) { r.rank = idx + 1; });
    return { seed: seed, rows: rows, fixtures: fixtures, matrix: matrix, duels: fixtures.length, orders: fixtures.length * RULES.ordersPerDuel * RULES.legs };
  }

  // ---- knockout bracket from league seeding (top 8) ----------------------------
  function runBracket(seed, leagueRows) {
    var seeds = leagueRows.slice(0, 8).map(function (r) { return r.bot; });
    function match(a, b, round, n) {
      var log = runDuel(a, b, seed + '|bracket|' + round + '|' + n + '|' + a.id + '-vs-' + b.id);
      var winner = log.winner ? Bots.botById(log.winner) : (log.totals.A >= log.totals.B ? a : b);
      return { round: round, a: a, b: b, totals: log.totals, winner: winner, hash: log.hash, draw: log.result === 'draw' };
    }
    var qf = [match(seeds[0], seeds[7], 'QF', 1), match(seeds[3], seeds[4], 'QF', 2),
              match(seeds[1], seeds[6], 'QF', 3), match(seeds[2], seeds[5], 'QF', 4)];
    var sf = [match(qf[0].winner, qf[1].winner, 'SF', 1), match(qf[2].winner, qf[3].winner, 'SF', 2)];
    var final = match(sf[0].winner, sf[1].winner, 'F', 1);
    return { qf: qf, sf: sf, final: final, champion: final.winner };
  }

  // ---- version comparison -------------------------------------------------------
  // Version X and version Y face the same three opponents on the same
  // seeds. Reports the score difference per opponent and every order
  // where the outcome changed between the two versions.
  function compareVersions(botX, botY, opponents, seeds) {
    var perOpponent = opponents.map(function (opp, k) {
      var seed = String(seeds[k]);
      var logX = runDuel(botX, opp, seed);
      var logY = runDuel(botY, opp, seed);
      var rowsX = flatten(logX), rowsY = flatten(logY);
      var changed = [];
      rowsX.forEach(function (rx, idx) {
        var ry = rowsY[idx];
        var xWon = rx.winnerBot === botX.id, yWon = ry.winnerBot === botY.id;
        var xProfit = xWon ? rx.profit : 0, yProfit = yWon ? ry.profit : 0;
        if (xWon !== yWon || xProfit !== yProfit || (rx.bidA.bid !== ry.bidA.bid)) {
          changed.push({
            leg: rx.leg, index: rx.index, size: rx.size, ceiling: rx.ceiling,
            xBid: rx.bidA.bid, yBid: ry.bidA.bid, oppBidX: rx.bidB.bid, oppBidY: ry.bidB.bid,
            xWon: xWon, yWon: yWon, xProfit: xProfit, yProfit: yProfit,
            swing: yProfit - xProfit
          });
        }
      });
      return {
        opponent: opp, seed: seed, logX: logX, logY: logY,
        xTotal: logX.totals.A, yTotal: logY.totals.A,
        xOppTotal: logX.totals.B, yOppTotal: logY.totals.B,
        diff: logY.totals.A - logX.totals.A,
        changed: changed
      };
    });
    var totalDiff = perOpponent.reduce(function (s, p) { return s + p.diff; }, 0);
    var changedCount = perOpponent.reduce(function (s, p) { return s + p.changed.length; }, 0);
    return { botX: botX, botY: botY, perOpponent: perOpponent, totalDiff: totalDiff, changedCount: changedCount };
  }

  // ---- duel log export / import ---------------------------------------------------
  function exportLog(log) {
    return JSON.stringify(log, null, 2);
  }
  function importLog(text) {
    var log = JSON.parse(text);
    if (!log || log.format !== 'botarena-duel/1') throw new Error('Not a botarena-duel/1 log.');
    if (!Array.isArray(log.legs) || log.legs.length !== 2) throw new Error('Log must hold exactly two legs.');
    if (!Array.isArray(log.orders) || log.orders.length !== RULES.ordersPerDuel) throw new Error('Log must hold exactly 30 orders.');
    var recomputed = logHash(log);
    return { log: log, hashOk: recomputed === log.hash, recomputed: recomputed };
  }

  // Content census: every number the broadcast strip prints, computed.
  function census() {
    var bots = Bots.BOTS.length;
    var pairings = bots * (bots - 1) / 2;
    var leagueDuels = pairings * 2;
    return {
      bots: bots,
      pairings: pairings,
      leagueDuels: leagueDuels,
      leagueOrders: leagueDuels * RULES.ordersPerDuel * RULES.legs,
      ordersPerDuel: RULES.ordersPerDuel,
      roundsPerDuel: RULES.ordersPerDuel * RULES.legs,
      capacity: RULES.startCapacity,
      screens: 7
    };
  }

  root.BotArenaEngine = {
    RULES: RULES,
    ordersForSeed: ordersForSeed,
    runDuel: runDuel,
    flatten: flatten,
    runLeague: runLeague,
    runBracket: runBracket,
    compareVersions: compareVersions,
    exportLog: exportLog,
    importLog: importLog,
    logHash: logHash,
    census: census,
    rngFrom: rngFrom
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.BotArenaEngine;
})(typeof window !== 'undefined' ? window : globalThis);

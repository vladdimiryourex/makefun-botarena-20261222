// BotArena v3 — championship season layer.
//
// Everything here is derived deterministically from the duel engine:
// six arena circuits host seeded round-robin pools, four divisions are
// snake-drafted from the league table, a 16-bot playoff crowns the
// season champion, Elo ratings walk every league fixture in order, and
// replay analytics dissect any duel log. Same seed, same season.
(function (root) {
  'use strict';
  var Bots = root.BotArenaBots;
  var Engine = root.BotArenaEngine;

  var CIRCUITS = [
    { id: 'foundry', name: 'FOUNDRY PRIME', tag: 'The molten opening circuit',
      color: '#fb923c', pool: 'top', blurb: 'The eight highest seeds open the season over cooling slag and conveyor fire.' },
    { id: 'harbor', name: 'HARBOR OF CRATES', tag: 'Small orders, ruthless docks',
      color: '#2dd4bf', pool: 'mid', blurb: 'Dock cranes, stacked cargo and a crowd that boos every pass.' },
    { id: 'velvet', name: 'VELVET VAULT', tag: 'Margin is the house religion',
      color: '#c084fc', pool: 'top', blurb: 'A casino-hangar where overpaying is applauded — by the rival.' },
    { id: 'glacier', name: 'GLACIER DOME', tag: 'Patience under floodlights',
      color: '#7dd3fc', pool: 'low', blurb: 'Thin air, thin margins: the dome rewards whoever waits longest.' },
    { id: 'neon', name: 'NEON NIGHT MARKET', tag: 'Contrarians trade after dark',
      color: '#818cf8', pool: 'mid', blurb: 'Uncontested ceilings change hands under a thousand signs.' },
    { id: 'crown', name: 'CROWN SPIRE', tag: 'The championship summit',
      color: '#facc15', pool: 'low', blurb: 'The final circuit: every bot is playing for a playoff seed.' }
  ];

  function poolFor(circuit, rows) {
    var bots = rows.map(function (r) { return r.bot; });
    if (circuit.pool === 'top') return bots.slice(0, 8);
    if (circuit.pool === 'mid') return bots.slice(8, 16);
    return bots.slice(16, 24);
  }

  // One circuit: an 8-bot single round-robin (28 duels, 1,680 orders),
  // fixture seeds derived from the season seed + circuit id.
  function runCircuit(seed, circuit, leagueRows) {
    var pool = poolFor(circuit, leagueRows);
    var table = {};
    pool.forEach(function (b) {
      table[b.id] = { bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0, scoreAgainst: 0 };
    });
    var fixtures = [];
    for (var i = 0; i < pool.length; i++) {
      for (var j = i + 1; j < pool.length; j++) {
        var a = pool[i], b = pool[j];
        var fixtureSeed = seed + '|circuit|' + circuit.id + '|' + a.id + '-vs-' + b.id;
        var log = Engine.runDuel(a, b, fixtureSeed);
        fixtures.push({ a: a.id, b: b.id, seed: fixtureSeed, totals: log.totals, winner: log.winner, hash: log.hash });
        var ta = table[a.id], tb = table[b.id];
        ta.played++; tb.played++;
        ta.scoreFor += log.totals.A; ta.scoreAgainst += log.totals.B;
        tb.scoreFor += log.totals.B; tb.scoreAgainst += log.totals.A;
        if (log.result === 'A') { ta.wins++; tb.losses++; ta.points += 3; }
        else if (log.result === 'B') { tb.wins++; ta.losses++; tb.points += 3; }
        else { ta.draws++; tb.draws++; ta.points += 1; tb.points += 1; }
      }
    }
    var rows = pool.map(function (b) {
      var t = table[b.id];
      t.diff = t.scoreFor - t.scoreAgainst;
      return t;
    }).sort(function (x, y) {
      return y.points - x.points || y.diff - x.diff || y.scoreFor - x.scoreFor ||
        (x.bot.id < y.bot.id ? -1 : 1);
    });
    rows.forEach(function (r, idx) { r.rank = idx + 1; });
    return { circuit: circuit, rows: rows, fixtures: fixtures, champion: rows[0].bot,
             duels: fixtures.length, orders: fixtures.length * 60 };
  }

  function runCircuits(seed, leagueRows) {
    return CIRCUITS.map(function (c) { return runCircuit(seed, c, leagueRows); });
  }

  // Four divisions of six, snake-drafted from league rank so every
  // division holds a contender, a midfield and a spoiler.
  var DIVISIONS = [
    { id: 'apex', name: 'APEX DIVISION', color: '#facc15' },
    { id: 'forge', name: 'FORGE DIVISION', color: '#fb923c' },
    { id: 'tide', name: 'TIDE DIVISION', color: '#2dd4bf' },
    { id: 'void', name: 'VOID DIVISION', color: '#a78bfa' }
  ];
  function divisions(leagueRows) {
    var out = DIVISIONS.map(function (d) {
      return { id: d.id, name: d.name, color: d.color, rows: [] };
    });
    leagueRows.forEach(function (row, idx) {
      var round = Math.floor(idx / 4);
      var slot = idx % 4;
      var target = round % 2 === 0 ? slot : 3 - slot;
      out[target].rows.push(row);
    });
    return out;
  }

  // 16-bot single-elimination playoff from league seeding:
  // 1v16, 8v9, 5v12, 4v13, 3v14, 6v11, 7v10, 2v15 — 15 matches.
  function runPlayoff(seed, leagueRows) {
    var seeds = leagueRows.slice(0, 16).map(function (r) { return r.bot; });
    function match(a, b, round, n) {
      var log = Engine.runDuel(a, b, seed + '|playoff|' + round + '|' + n + '|' + a.id + '-vs-' + b.id);
      var winner = log.winner ? Bots.botById(log.winner) : (log.totals.A >= log.totals.B ? a : b);
      return { round: round, a: a, b: b, totals: log.totals, winner: winner,
               hash: log.hash, draw: log.result === 'draw' };
    }
    var pairings = [[0, 15], [7, 8], [4, 11], [3, 12], [2, 13], [5, 10], [6, 9], [1, 14]];
    var r16 = pairings.map(function (p, i) { return match(seeds[p[0]], seeds[p[1]], 'R16', i + 1); });
    var qf = [0, 1, 2, 3].map(function (i) {
      return match(r16[i * 2].winner, r16[i * 2 + 1].winner, 'QF', i + 1);
    });
    var sf = [match(qf[0].winner, qf[1].winner, 'SF', 1),
              match(qf[2].winner, qf[3].winner, 'SF', 2)];
    var final = match(sf[0].winner, sf[1].winner, 'FINAL', 1);
    return { r16: r16, qf: qf, sf: sf, final: final, champion: final.winner, matches: 15 };
  }

  // Elo walked through every league fixture in fixture order (K=24,
  // margin-aware: bigger score gaps move ratings further).
  function eloRatings(league) {
    var rating = {};
    Bots.BOTS.forEach(function (b) { rating[b.id] = 1500; });
    league.fixtures.forEach(function (f) {
      var ra = rating[f.home], rb = rating[f.away];
      var expectedA = 1 / (1 + Math.pow(10, (rb - ra) / 400));
      var actualA = f.winner === f.home ? 1 : f.winner === f.away ? 0 : 0.5;
      var margin = Math.min(2, 1 + Math.abs(f.totals.A - f.totals.B) / 60);
      var delta = 24 * margin * (actualA - expectedA);
      rating[f.home] = ra + delta;
      rating[f.away] = rb - delta;
    });
    return Bots.BOTS.map(function (b) {
      return { bot: b, rating: Math.round(rating[b.id]) };
    }).sort(function (x, y) { return y.rating - x.rating; });
  }

  // Season awards, every one computed from the league table + fixtures.
  function awards(league) {
    var rows = league.rows;
    function best(fn, dir) {
      return rows.slice().sort(function (x, y) { return dir * (fn(y) - fn(x)); })[0];
    }
    var giantKills = {};
    var topIds = rows.slice(0, 4).map(function (r) { return r.bot.id; });
    league.fixtures.forEach(function (f) {
      if (f.winner && topIds.indexOf(f.winner) === -1) {
        var loser = f.winner === f.home ? f.away : f.home;
        if (topIds.indexOf(loser) !== -1) giantKills[f.winner] = (giantKills[f.winner] || 0) + 1;
      }
    });
    var killer = rows.slice().sort(function (x, y) {
      return (giantKills[y.bot.id] || 0) - (giantKills[x.bot.id] || 0);
    })[0];
    return [
      { name: 'GOLDEN BID', bot: best(function (r) { return r.avgScore; }, 1),
        detail: 'highest average duel score' },
      { name: 'IRON WALL', bot: best(function (r) { return r.scoreAgainst; }, -1),
        detail: 'fewest points conceded all season' },
      { name: 'GIANT KILLER', bot: killer,
        detail: (giantKills[killer.bot.id] || 0) + ' wins over top-4 seeds' },
      { name: 'MARATHON ENGINE', bot: best(function (r) { return r.scoreFor; }, 1),
        detail: 'most total profit banked' },
      { name: 'DRAW SPECIALIST', bot: best(function (r) { return r.draws; }, 1),
        detail: 'most drawn duels' }
    ];
  }

  // Replay analytics for one duel log: turning point, efficiency,
  // pass discipline and the closest shaves, from the flattened rows.
  function analyze(log) {
    var rows = Engine.flatten(log);
    var swing = 0, turning = rows[0];
    rows.forEach(function (r, i) {
      if (i === 0) return;
      var delta = Math.abs((r.runA - r.runB) - (rows[i - 1].runA - rows[i - 1].runB));
      if (delta > swing) { swing = delta; turning = r; }
    });
    function sideStats(isA) {
      var won = 0, profit = 0, passes = 0, valid = 0, spent = 0;
      rows.forEach(function (r) {
        var bid = isA ? r.bidA : r.bidB;
        if (bid.bid == null) passes++;
        else if (bid.valid) valid++;
        if ((isA && r.winnerBot === log.botA) || (!isA && r.winnerBot === log.botB)) {
          won++; profit += r.profit; spent += r.size;
        }
      });
      return { won: won, profit: profit, passes: passes, valid: valid,
               efficiency: spent ? profit / spent : 0 };
    }
    var deadHeats = rows.filter(function (r) {
      return r.bidA.valid && r.bidB.valid && r.bidA.bid === r.bidB.bid;
    }).length;
    var unclaimed = rows.filter(function (r) { return !r.winnerBot; }).length;
    return { turning: turning, swing: swing, a: sideStats(true), b: sideStats(false),
             deadHeats: deadHeats, unclaimed: unclaimed };
  }

  function census() {
    var base = Engine.census();
    return {
      bots: base.bots,
      pairings: base.pairings,
      leagueDuels: base.leagueDuels,
      leagueOrders: base.leagueOrders,
      circuits: CIRCUITS.length,
      circuitDuels: CIRCUITS.length * 28,
      divisions: DIVISIONS.length,
      playoffBots: 16,
      playoffMatches: 15,
      screens: 7
    };
  }

  root.BotArenaSeason = {
    CIRCUITS: CIRCUITS,
    DIVISIONS: DIVISIONS,
    runCircuit: runCircuit,
    runCircuits: runCircuits,
    divisions: divisions,
    runPlayoff: runPlayoff,
    eloRatings: eloRatings,
    awards: awards,
    analyze: analyze,
    census: census
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.BotArenaSeason;
})(typeof window !== 'undefined' ? window : globalThis);

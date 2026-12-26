// BotArena — broadcast UI. Renders the duel engine's deterministic logs
// as a televised arena: fighters, scorebug, bid cards, momentum chart,
// commentary wire, plus replay / league / version-lab / bots / developer
// screens. No network, no assets: robots are inline SVG, charts are SVG.
(function () {
  'use strict';
  var Bots = window.BotArenaBots, Engine = window.BotArenaEngine, Season = window.BotArenaSeason;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var fmt = function (n) { return Number(n).toLocaleString('en-US'); };

  var customBots = [];
  function allBots() { return Bots.BOTS.concat(customBots); }
  function botById(id) {
    var list = allBots();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return Bots.BOTS[0];
  }

  var state = {
    screen: 'arena',
    duel: null, rows: [], step: 39, playing: false, timer: null,
    replay: null, replayRows: [], replayStep: 39,
    league: null, bracket: null, compare: null, season: null
  };

  // ---------------- robot portraits (inline SVG) ----------------
  var EMBLEMS = {
    bolt: '<path d="M6 -14 L-7 3 L-1 3 L-5 14 L8 -4 L2 -4 Z" fill="#fff"/>',
    coin: '<circle r="11.5" fill="none" stroke="#fff" stroke-width="3"/><path d="M0 -7 L2.2 -2.2 L7 -2 L3.4 1.4 L4.6 6.4 L0 3.6 L-4.6 6.4 L-3.4 1.4 L-7 -2 L-2.2 -2.2 Z" fill="#fff"/>',
    gear: '<g fill="#fff"><rect x="-2.6" y="-13.5" width="5.2" height="27" rx="1.6"/><rect x="-2.6" y="-13.5" width="5.2" height="27" rx="1.6" transform="rotate(45)"/><rect x="-2.6" y="-13.5" width="5.2" height="27" rx="1.6" transform="rotate(90)"/><rect x="-2.6" y="-13.5" width="5.2" height="27" rx="1.6" transform="rotate(135)"/></g><circle r="8.6" fill="#fff"/><circle r="3.8" fill="#0b1026"/>',
    dice: '<rect x="-11" y="-11" width="22" height="22" rx="4" fill="#fff"/><g fill="#333"><circle cx="-5" cy="-5" r="2.6"/><circle cx="5" cy="5" r="2.6"/><circle cx="5" cy="-5" r="2.6"/><circle cx="-5" cy="5" r="2.6"/></g>',
    target: '<circle r="12" fill="none" stroke="#fff" stroke-width="3"/><circle r="6.5" fill="none" stroke="#fff" stroke-width="2.5"/><circle r="2.4" fill="#fff"/>',
    lock: '<rect x="-9" y="-2" width="18" height="14" rx="3" fill="#fff"/><path d="M-6 -2 v-4 a6 6 0 0 1 12 0 v4" fill="none" stroke="#fff" stroke-width="3.4"/><circle cy="5" r="2.6" fill="#333"/>',
    crown: '<path d="M-13 9 L-15 -7 L-6 1 L0 -11 L6 1 L15 -7 L13 9 Z" fill="#fff"/>',
    wave: '<path d="M-14 0 q7 -11 14 0 q7 11 14 0" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round"/><path d="M-14 9 q7 -11 14 0 q7 11 14 0" fill="none" stroke="#ffffff88" stroke-width="3" stroke-linecap="round"/>',
    bell: '<path d="M0 -13 a10 10 0 0 1 10 10 l2 7 h-24 l2 -7 a10 10 0 0 1 10 -10z" fill="#fff"/><circle cy="9" r="3.4" fill="#fff"/>',
    scale: '<path d="M0 -13 v22 M-12 -7 h24 M-12 -7 l-6 11 h12 Z M12 -7 l-6 11 h12 Z" fill="none" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>',
    mask: '<path d="M-14 -6 q14 -8 28 0 q-2 14 -14 14 q-12 0 -14 -14z" fill="#fff"/><circle cx="-6" cy="-1" r="2.6" fill="#333"/><circle cx="6" cy="-1" r="2.6" fill="#333"/>',
    mirror: '<ellipse rx="9" ry="13" fill="#fff"/><ellipse rx="5" ry="9" fill="#9be7ff"/>',
    orbit: '<circle r="5" fill="#fff"/><ellipse rx="14" ry="6" fill="none" stroke="#fff" stroke-width="2.6" transform="rotate(-24)"/><circle cx="12" cy="-7" r="3" fill="#fff"/>',
    flame: '<path d="M0 -15 q9 9 6 17 q-2 8 -6 11 q-5 -3 -7 -10 q-2 -9 7 -18z" fill="#fff"/><path d="M0 -4 q5 6 2 11 q-2 4 -2 4 q-4 -5 0 -15z" fill="#fb923c"/>',
    snow: '<g stroke="#fff" stroke-width="3" stroke-linecap="round"><path d="M0 -14 v28 M-12 -7 l24 14 M12 -7 l-24 14"/><path d="M0 -14 l-5 6 M0 -14 l5 6 M0 14 l-5 -6 M0 14 l5 -6"/></g>',
    anchor: '<circle cy="-10" r="4.5" fill="none" stroke="#fff" stroke-width="3"/><path d="M0 -6 v19 M-9 2 h18 M-13 6 q1 9 13 9 q12 0 13 -9 M-13 6 l-2 -6 M-13 6 l6 -1 M13 6 l2 -6 M13 6 l-6 -1" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/>'
  };
  function robotSVG(bot, uid) {
    var c1 = bot.color, c2 = bot.color2, r = bot.robot || { antenna: 'spike', eyes: 'visor', emblem: 'bolt' };
    var gid = 'g' + uid + bot.id, did = 'd' + uid + bot.id, lid = 'l' + uid + bot.id;
    var antenna = '';
    if (r.antenna === 'spike') antenna = '<path d="M112 30 L120 0 L128 30 Z" fill="' + c1 + '" stroke="#ffffff66"/><circle cx="120" cy="3" r="6" fill="#fff"/><circle cx="120" cy="3" r="11" fill="' + c1 + '" opacity=".35"/>';
    if (r.antenna === 'halo') antenna = '<ellipse cx="120" cy="12" rx="36" ry="9" fill="none" stroke="' + c1 + '" stroke-width="6"/><ellipse cx="120" cy="12" rx="36" ry="9" fill="none" stroke="#ffffff88" stroke-width="2"/>';
    if (r.antenna === 'dish') antenna = '<path d="M88 20 a34 34 0 0 1 64 0 l-32 13 Z" fill="' + c1 + '" stroke="#ffffff66"/><path d="M96 17 a26 26 0 0 1 48 0 l-24 9 Z" fill="#ffffff55"/><line x1="120" y1="30" x2="120" y2="44" stroke="' + c1 + '" stroke-width="6"/>';
    if (r.antenna === 'ears') antenna = '<circle cx="58" cy="60" r="17" fill="url(#' + did + ')" stroke="' + c1 + '" stroke-width="3"/><circle cx="182" cy="60" r="17" fill="url(#' + did + ')" stroke="' + c1 + '" stroke-width="3"/><circle cx="58" cy="60" r="7" fill="' + c1 + '"/><circle cx="182" cy="60" r="7" fill="' + c1 + '"/>';
    var eyes = '';
    if (r.eyes === 'visor') eyes = '<rect x="78" y="62" width="84" height="24" rx="12" fill="#05081a"/><rect x="86" y="69" width="68" height="9" rx="4.5" fill="' + c1 + '"/><rect x="86" y="69" width="68" height="4" rx="2" fill="#ffffffaa"/>';
    if (r.eyes === 'twin') eyes = '<circle cx="97" cy="74" r="13" fill="#05081a"/><circle cx="143" cy="74" r="13" fill="#05081a"/><circle cx="97" cy="74" r="6" fill="' + c1 + '"/><circle cx="143" cy="74" r="6" fill="' + c1 + '"/><circle cx="99" cy="71" r="2" fill="#fff"/><circle cx="145" cy="71" r="2" fill="#fff"/>';
    if (r.eyes === 'cyclops') eyes = '<circle cx="120" cy="74" r="21" fill="#05081a"/><circle cx="120" cy="74" r="11" fill="' + c1 + '"/><circle cx="124" cy="70" r="3.4" fill="#fff"/><circle cx="120" cy="74" r="17" fill="none" stroke="' + c1 + '" stroke-width="2" opacity=".6"/>';
    if (r.eyes === 'shades') eyes = '<path d="M70 60 h100 l-7 27 h-35 l-8 -11 -8 11 h-35 Z" fill="#05081a"/><rect x="79" y="66" width="29" height="6" rx="3" fill="' + c1 + '"/><rect x="132" y="66" width="29" height="6" rx="3" fill="' + c1 + '"/>';
    return '<svg class="robot" viewBox="0 0 240 272" role="img" aria-label="' + esc(bot.name) + '">' +
      '<defs>' +
      '<linearGradient id="' + gid + '" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="#ffffff" stop-opacity=".28"/><stop offset=".1" stop-color="' + c1 + '"/><stop offset=".62" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/></linearGradient>' +
      '<linearGradient id="' + did + '" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="#3b4a9e"/><stop offset=".5" stop-color="#141c48"/><stop offset="1" stop-color="#05081a"/></linearGradient>' +
      '<radialGradient id="' + lid + '" cx=".5" cy=".5" r=".5">' +
      '<stop offset="0" stop-color="' + c1 + '" stop-opacity=".55"/><stop offset="1" stop-color="' + c1 + '" stop-opacity="0"/></radialGradient>' +
      '</defs>' +
      '<ellipse cx="120" cy="140" rx="112" ry="128" fill="url(#' + lid + ')"/>' +
      '<ellipse cx="120" cy="262" rx="86" ry="10" fill="#000" opacity=".55"/>' +
      '<ellipse cx="120" cy="260" rx="62" ry="7" fill="' + c1 + '" opacity=".28"/>' +
      antenna +
      // backpack thrusters peeking behind the shoulders
      '<rect x="34" y="104" width="24" height="74" rx="10" fill="url(#' + did + ')" stroke="' + c1 + '" stroke-width="2"/>' +
      '<rect x="182" y="104" width="24" height="74" rx="10" fill="url(#' + did + ')" stroke="' + c1 + '" stroke-width="2"/>' +
      '<path d="M40 178 l6 22 l6 -22 Z" fill="' + c1 + '" opacity=".85"/><path d="M188 178 l6 22 l6 -22 Z" fill="' + c1 + '" opacity=".85"/>' +
      // arms: upper arm, elbow disc, forearm armor, three-prong claw
      '<path d="M62 132 L30 178 L52 192 L76 152 Z" fill="url(#' + did + ')" stroke="#ffffff33"/>' +
      '<path d="M178 132 L210 178 L188 192 L164 152 Z" fill="url(#' + did + ')" stroke="#ffffff33"/>' +
      '<circle cx="42" cy="186" r="13" fill="url(#' + gid + ')" stroke="#ffffff55"/><circle cx="198" cy="186" r="13" fill="url(#' + gid + ')" stroke="#ffffff55"/>' +
      '<path d="M34 196 L18 232 L40 240 L52 208 Z" fill="url(#' + gid + ')" stroke="#ffffff44"/>' +
      '<path d="M206 196 L222 232 L200 240 L188 208 Z" fill="url(#' + gid + ')" stroke="#ffffff44"/>' +
      '<path d="M20 238 l-8 18 M30 242 l-2 19 M40 240 l5 18" stroke="#cbd5e1" stroke-width="6" stroke-linecap="round"/>' +
      '<path d="M220 238 l8 18 M210 242 l2 19 M200 240 l-5 18" stroke="#cbd5e1" stroke-width="6" stroke-linecap="round"/>' +
      // legs: thigh, knee disc, shin armor, wide boots
      '<path d="M82 204 L76 236 L104 236 L106 204 Z" fill="url(#' + did + ')"/>' +
      '<path d="M158 204 L164 236 L136 236 L134 204 Z" fill="url(#' + did + ')"/>' +
      '<circle cx="91" cy="224" r="10" fill="url(#' + gid + ')" stroke="#ffffff55"/><circle cx="149" cy="224" r="10" fill="url(#' + gid + ')" stroke="#ffffff55"/>' +
      '<path d="M74 234 h34 l4 24 h-42 Z" fill="url(#' + gid + ')" stroke="#ffffff44"/>' +
      '<path d="M166 234 h-34 l-4 24 h42 Z" fill="url(#' + gid + ')" stroke="#ffffff44"/>' +
      '<rect x="62" y="256" width="56" height="13" rx="6" fill="#0a1030" stroke="' + c1 + '" stroke-width="2"/>' +
      '<rect x="122" y="256" width="56" height="13" rx="6" fill="#0a1030" stroke="' + c1 + '" stroke-width="2"/>' +
      // torso: tapered chest plate with side shading, core ring, vents, belt
      '<path d="M56 118 q64 -22 128 0 l10 82 q-74 20 -148 0 Z" fill="url(#' + gid + ')" stroke="#ffffff66" stroke-width="2"/>' +
      '<path d="M120 104 q32 -8 64 14 l10 82 q-37 10 -74 8 Z" fill="#000" opacity=".14"/>' +
      '<path d="M64 124 q56 -18 112 0" fill="none" stroke="#ffffff88" stroke-width="3"/>' +
      '<path d="M60 168 h120 M64 192 h112" stroke="#00000044" stroke-width="3"/>' +
      '<rect x="84" y="128" width="72" height="58" rx="14" fill="#05081a" opacity=".92" stroke="#ffffff33"/>' +
      '<circle cx="120" cy="157" r="25" fill="none" stroke="' + c1 + '" stroke-width="3" opacity=".9"/>' +
      '<circle cx="120" cy="157" r="25" fill="' + c1 + '" opacity=".16"/>' +
      '<g transform="translate(120,157) scale(1.25)">' + (EMBLEMS[r.emblem] || EMBLEMS.bolt) + '</g>' +
      '<g fill="#05081a" opacity=".75"><rect x="66" y="140" width="12" height="4" rx="2"/><rect x="66" y="150" width="12" height="4" rx="2"/><rect x="66" y="160" width="12" height="4" rx="2"/>' +
      '<rect x="162" y="140" width="12" height="4" rx="2"/><rect x="162" y="150" width="12" height="4" rx="2"/><rect x="162" y="160" width="12" height="4" rx="2"/></g>' +
      '<rect x="70" y="196" width="100" height="14" rx="6" fill="#0a1030" stroke="#ffffff33"/>' +
      '<g fill="' + c1 + '"><circle cx="86" cy="203" r="3.4"/><circle cx="103" cy="203" r="3.4"/><circle cx="120" cy="203" r="4.2" fill="#ffd23f"/><circle cx="137" cy="203" r="3.4"/><circle cx="154" cy="203" r="3.4"/></g>' +
      // shoulder pauldrons with hazard stripes
      '<path d="M34 128 q4 -34 40 -36 l8 34 q-26 12 -48 2 Z" fill="url(#' + gid + ')" stroke="#ffffff66" stroke-width="2"/>' +
      '<path d="M206 128 q-4 -34 -40 -36 l-8 34 q26 12 48 2 Z" fill="url(#' + gid + ')" stroke="#ffffff66" stroke-width="2"/>' +
      '<path d="M42 112 l30 -8 M46 122 l30 -8" stroke="#0a1030" stroke-width="5" opacity=".55"/>' +
      '<path d="M198 112 l-30 -8 M194 122 l-30 -8" stroke="#0a1030" stroke-width="5" opacity=".55"/>' +
      '<circle cx="56" cy="104" r="5" fill="#fff" opacity=".9"/><circle cx="184" cy="104" r="5" fill="#fff" opacity=".9"/>' +
      // neck + head: helmet dome, faceplate, cheek guards, chin grille
      '<rect x="106" y="104" width="28" height="16" fill="url(#' + did + ')"/>' +
      '<path d="M64 108 v-38 q0 -34 56 -34 q56 0 56 34 v38 q-56 14 -112 0 Z" fill="url(#' + gid + ')" stroke="#ffffff66" stroke-width="2"/>' +
      '<path d="M120 36 q56 0 56 34 v38 q-28 7 -56 7 Z" fill="#000" opacity=".12"/>' +
      '<path d="M74 52 q10 -12 34 -14" fill="none" stroke="#ffffffcc" stroke-width="5" stroke-linecap="round"/>' +
      '<rect x="74" y="52" width="92" height="48" rx="16" fill="#0d1642" opacity=".82" stroke="#ffffff2e"/>' + eyes +
      '<path d="M64 84 l14 4 v20 l-14 -4 Z" fill="' + c2 + '"/><path d="M176 84 l-14 4 v20 l14 -4 Z" fill="' + c2 + '"/>' +
      '<g fill="#05081a" opacity=".85"><rect x="104" y="94" width="5" height="10" rx="2"/><rect x="114" y="94" width="5" height="10" rx="2"/><rect x="124" y="94" width="5" height="10" rx="2"/><rect x="134" y="94" width="5" height="10" rx="2"/></g>' +
      '<circle cx="72" cy="46" r="3" fill="#ffffffaa"/><circle cx="168" cy="46" r="3" fill="#ffffffaa"/>' +
      '</svg>';
  }

  function gauge(capacity, color) {
    var cells = '';
    for (var i = 0; i < 24; i++) {
      cells += '<i class="' + (i < capacity ? 'on' : '') + '"' +
        (i < capacity ? ' style="background:' + color + ';border-color:' + color + ';color:' + color + '"' : '') + '></i>';
    }
    return '<div class="gauge" title="Capacity left: ' + capacity + ' of 24">' + cells + '</div>';
  }

  // ---------------- census strip + ticker ----------------
  function renderStrip() {
    var c = Season.census();
    $('strip').innerHTML =
      '<span><b>' + c.bots + '</b> BOTS</span><span class="sep">•</span>' +
      '<span><b>' + c.leagueDuels + '</b> LEAGUE DUELS</span><span class="sep">•</span>' +
      '<span><b>' + fmt(c.leagueOrders) + '</b> ORDERS</span><span class="sep">•</span>' +
      '<span><b>' + c.circuits + '</b> CIRCUITS</span><span class="sep">•</span>' +
      '<span><b>16</b>-BOT PLAYOFF</span><span class="sep">•</span>' +
      '<span>HASH REPLAY</span>';
  }
  function ticker(lines) {
    $('ticker-text').innerHTML = lines.join(' &nbsp;◆&nbsp; ');
  }

  // ---------------- arena ----------------
  function newDuel(botAId, botBId, seed, step) {
    stopPlay();
    state.duel = Engine.runDuel(botById(botAId), botById(botBId), seed);
    state.rows = Engine.flatten(state.duel);
    state.step = step == null ? 0 : Math.max(0, Math.min(59, step));
    $('sel-a').value = botAId; $('sel-b').value = botBId; $('inp-seed').value = seed;
    renderArena();
  }
  function bidCard(bidInfo, won, label) {
    if (bidInfo.bid == null) {
      return '<div class="bid-card pass"><div class="bid-text"><div class="bid-label">' + label + '</div>' +
        '<div class="bid-note">' + esc(bidInfo.reason) + '</div></div>' +
        '<div class="bid-value">PASS</div></div>';
    }
    var note = bidInfo.valid ? (won ? '★ WINS THE ORDER' : 'valid, but beaten') : 'invalid: ' + bidInfo.reason;
    return '<div class="bid-card' + (won ? ' win' : '') + '"><div class="bid-text"><div class="bid-label">' + label + '</div>' +
      '<div class="bid-note">' + esc(note) + '</div></div>' +
      '<div class="bid-value">' + bidInfo.bid + '</div></div>';
  }
  function fighterHTML(bot, row, side) {
    var won = row.winnerBot === bot.id;
    var lost = row.winnerBot && row.winnerBot !== bot.id;
    var bid = side === 'A' ? row.bidA : row.bidB;
    var cap = side === 'A' ? row.capA : row.capB;
    var seat = side === 'A' ? row.seatOfA : (row.seatOfA === 'A' ? 'B' : 'A');
    return '<div class="crown">' + (won ? '👑' : '') + '</div>' + robotSVG(bot, 'arena' + side) +
      '<div class="nameplate"><div class="fighter-name" style="color:' + bot.color + '">' + esc(bot.name) + '</div>' +
      '<div class="fighter-title">' + esc(bot.title.toUpperCase()) + ' · SEAT ' + seat + (seat === 'A' ? ' (TIE PRIORITY)' : '') + '</div>' +
      '<div class="cap-row">' + gauge(cap, bot.color) +
      '<div class="cap-line">CAP <b>' + cap + '</b>/24</div></div></div>' +
      bidCard(bid, won, 'SEALED BID');
  }
  function momentumSVG(rows, step, botA, botB) {
    var W = 560, H = 64, pad = 8;
    var max = 10;
    rows.forEach(function (r) { max = Math.max(max, r.runA, r.runB); });
    function pts(key) {
      return rows.map(function (r, i) {
        return (pad + i * (W - 2 * pad) / 59).toFixed(1) + ',' + (H - 12 - (r[key] / max) * (H - 26)).toFixed(1);
      }).join(' ');
    }
    var x = pad + step * (W - 2 * pad) / 59;
    var midX = pad + 29.5 * (W - 2 * pad) / 59;
    return '<svg viewBox="0 0 ' + W + ' ' + H + '">' +
      '<line x1="' + midX + '" y1="4" x2="' + midX + '" y2="' + (H - 10) + '" stroke="#5468c9" stroke-dasharray="4 4"/>' +
      '<text x="' + (midX - 4) + '" y="14" fill="#9fb0e8" font-size="10" text-anchor="end" font-weight="700">LEG 1</text>' +
      '<text x="' + (midX + 4) + '" y="14" fill="#9fb0e8" font-size="10" font-weight="700">LEG 2 · SEATS SWAPPED</text>' +
      '<polyline points="' + pts('runA') + '" fill="none" stroke="' + botA.color + '" stroke-width="3" stroke-linejoin="round"/>' +
      '<polyline points="' + pts('runB') + '" fill="none" stroke="' + botB.color + '" stroke-width="3" stroke-linejoin="round"/>' +
      '<line x1="' + x + '" y1="4" x2="' + x + '" y2="' + (H - 10) + '" stroke="#ffd23f" stroke-width="2"/>' +
      '<text x="' + pad + '" y="' + (H - 1) + '" fill="' + botA.color + '" font-size="11" font-weight="900">' + esc(botA.name) + ' ' + rows[step].runA + '</text>' +
      '<text x="' + (W - pad) + '" y="' + (H - 1) + '" fill="' + botB.color + '" font-size="11" font-weight="900" text-anchor="end">' + rows[step].runB + ' ' + esc(botB.name) + '</text>' +
      '</svg>';
  }
  function capacitySVG(rows, step, botA, botB) {
    var W = 560, H = 30, pad = 8;
    function pts(key) {
      var start = (pad) + ',' + (H - 8 - 24 / 24 * (H - 16));
      return start + ' ' + rows.map(function (r, i) {
        return (pad + (i + 1) * (W - 2 * pad) / 60).toFixed(1) + ',' + (H - 8 - (r[key] / 24) * (H - 16)).toFixed(1);
      }).join(' ');
    }
    return '<svg viewBox="0 0 ' + W + ' ' + H + '">' +
      '<polyline points="' + pts('capA') + '" fill="none" stroke="' + botA.color + '" stroke-width="2.4"/>' +
      '<polyline points="' + pts('capB') + '" fill="none" stroke="' + botB.color + '" stroke-width="2.4"/>' +
      '<text x="' + (W - pad) + '" y="11" fill="#9fb0e8" font-size="10" font-weight="700" text-anchor="end">CAPACITY CURVES (RESETS TO 24 IN LEG 2)</text></svg>';
  }
  function commentary(row, botA, botB, log) {
    log = log || state.duel;
    var winner = row.winnerBot === botA.id ? botA : row.winnerBot === botB.id ? botB : null;
    var lines = [];
    lines.push('<b>ORDER ' + (row.index + 1) + '/30 · LEG ' + row.leg + '</b> — ' + row.size + ' units, ceiling ' + row.ceiling + ' pts');
    if (winner) lines.push('<b>' + esc(winner.name) + '</b> banks <b>+' + row.profit + '</b> profit');
    else lines.push('No valid bid — the order rolls away unclaimed');
    lines.push('Score <b>' + row.runA + '–' + row.runB + '</b> · capacity ' + row.capA + ' vs ' + row.capB);
    if (row.capA === 0 || row.capB === 0) lines.push('<b>' + esc(row.capA === 0 ? botA.name : botB.name) + '</b> is out of capacity!');
    lines.push('Seed <b>' + esc(log.seed) + '</b> · log hash <b>' + log.hash + '</b>');
    return lines;
  }
  function renderArena() {
    var log = state.duel, row = state.rows[state.step];
    var botA = botById(log.botA), botB = botById(log.botB);
    $('pill-seed').textContent = log.seed;
    $('pill-hash').textContent = log.hash;
    $('scorebug').innerHTML =
      '<div class="bug-side" style="background:linear-gradient(90deg,' + botA.color2 + ',' + botA.color + '88)">' +
        '<div><div class="bug-name">' + esc(botA.name) + '</div><div class="bug-arch">' + esc(botA.archetype.toUpperCase()) + ' · LEG ' + row.legScoreA + '</div></div>' +
        '<div class="bug-score">' + row.runA + '</div></div>' +
      '<div class="bug-mid"><div class="bug-leg">LEG ' + row.leg + ' OF 2 · SEATS ' + (row.leg === 1 ? 'AS DRAWN' : 'SWAPPED') + '</div>' +
        '<div class="bug-order">ORDER ' + (row.index + 1) + ' / 30</div>' +
        '<div class="bug-seed">SEED ' + esc(log.seed) + ' · LOG ' + log.hash + '</div></div>' +
      '<div class="bug-side right" style="background:linear-gradient(270deg,' + botB.color2 + ',' + botB.color + '88)">' +
        '<div><div class="bug-name">' + esc(botB.name) + '</div><div class="bug-arch">' + esc(botB.archetype.toUpperCase()) + ' · LEG ' + row.legScoreB + '</div></div>' +
        '<div class="bug-score">' + row.runB + '</div></div>';

    var fa = $('fighter-a'), fb = $('fighter-b');
    fa.className = 'fighter left' + (row.winnerBot === botA.id ? ' winner' : row.winnerBot ? ' loser' : '');
    fb.className = 'fighter right' + (row.winnerBot === botB.id ? ' winner' : row.winnerBot ? ' loser' : '');
    fa.innerHTML = fighterHTML(botA, row, 'A');
    fb.innerHTML = fighterHTML(botB, row, 'B');

    var crates = '';
    for (var i = 0; i < row.size; i++) crates += '📦';
    var verdict = row.winnerBot
      ? '★ ' + esc(botById(row.winnerBot).name) + ' +' + row.profit + ' PTS'
      : '— NO WINNER —';
    $('order-card').innerHTML =
      '<div class="vs-badge" aria-hidden="true">VS</div>' +
      '<div class="oc-label">DELIVERY ORDER #' + (row.index + 1) + ' · LEG ' + row.leg + '</div>' +
      '<div class="oc-conveyor"><span class="oc-size">' + crates + '</span></div>' +
      '<div class="oc-grid">' +
        '<div class="oc-cell"><div class="k">SIZE</div><div class="v">' + row.size + '</div></div>' +
        '<div class="oc-cell"><div class="k">CEILING</div><div class="v gold">' + row.ceiling + '</div></div>' +
        '<div class="oc-cell"><div class="k">COST</div><div class="v">' + row.cost + '</div></div>' +
        '<div class="oc-cell"><div class="k">MAX PROFIT</div><div class="v green">+' + (row.ceiling - row.cost) + '</div></div>' +
        '<div class="oc-cell"><div class="k">DENSITY</div><div class="v">' + ((row.ceiling - row.cost) / row.size).toFixed(1) + '</div></div>' +
        '<div class="oc-cell"><div class="k">STEP</div><div class="v">' + (state.step + 1) + '/60</div></div>' +
      '</div>' +
      '<div class="oc-why">' + esc(row.why) + '</div>' +
      '<div class="oc-verdict" style="color:' + (row.winnerBot ? botById(row.winnerBot).color : '#9fb0e8') + '">' + verdict + '</div>';

    $('momentum').innerHTML = momentumSVG(state.rows, state.step, botA, botB);
    $('capacity-curves').innerHTML = capacitySVG(state.rows, state.step, botA, botB);
    $('scrub').value = state.step;
    var final = state.step === 59;
    $('arena-status').innerHTML = final
      ? '🏁 Final: <b>' + log.totals.A + '–' + log.totals.B + '</b> — ' +
        (log.winner ? esc(botById(log.winner).name) + ' wins the duel.' : 'a draw.') +
        ' Replay it from seed <b>' + esc(log.seed) + '</b>, hash <b>' + log.hash + '</b>.'
      : 'Step ' + (state.step + 1) + ' of 60 · leg ' + row.leg + ', order ' + (row.index + 1) +
        ' · duel totals so far <b>' + row.runA + '–' + row.runB + '</b> (final ' + log.totals.A + '–' + log.totals.B + ')';

    var from = Math.max(0, Math.min(state.step - 1, 56));
    var logHtml = '';
    for (var k = from; k < Math.min(60, from + 4); k++) {
      var r = state.rows[k];
      logHtml += '<div class="row-log' + (k === state.step ? ' now' : '') + '">' +
        '<span class="mono">L' + r.leg + ' #' + (r.index + 1) + ' · ' + r.size + 'u ≤' + r.ceiling + '</span>' +
        '<span class="mono">' + (r.bidA.bid == null ? 'PASS' : r.bidA.bid) + ' vs ' + (r.bidB.bid == null ? 'PASS' : r.bidB.bid) + '</span>' +
        '<b style="color:' + (r.winnerBot ? botById(r.winnerBot).color : '#9fb0e8') + '">' +
        (r.winnerBot ? esc(botById(r.winnerBot).name) + ' +' + r.profit : '—') + '</b></div>';
    }
    $('mini-log').innerHTML = logHtml;
    ticker(commentary(row, botA, botB));
  }
  function setStep(n) {
    state.step = Math.max(0, Math.min(59, n));
    renderArena();
  }
  function stopPlay() {
    state.playing = false;
    if (state.timer) { clearInterval(state.timer); state.timer = null; }
    var b = $('btn-play'); if (b) b.textContent = '▶ Play';
  }
  function togglePlay() {
    if (state.playing) { stopPlay(); return; }
    if (state.step >= 59) state.step = 0;
    state.playing = true;
    $('btn-play').textContent = '⏸ Pause';
    state.timer = setInterval(function () {
      if (state.step >= 59) { stopPlay(); return; }
      setStep(state.step + 1);
      if (state.step >= 59) stopPlay();
    }, Number($('sel-speed').value));
    renderArena();
  }

  // ---------------- replay ----------------
  function openReplay(botAId, botBId, seed, step, importedLog) {
    state.replay = importedLog || Engine.runDuel(botById(botAId), botById(botBId), seed);
    state.replayRows = Engine.flatten(state.replay);
    state.replayStep = step == null ? 0 : Math.max(0, Math.min(59, step));
    $('rp-a').value = state.replay.botA; $('rp-b').value = state.replay.botB;
    $('rp-seed').value = state.replay.seed;
    renderReplay();
  }
  function renderReplay() {
    var log = state.replay, row = state.replayRows[state.replayStep];
    var botA = botById(log.botA), botB = botById(log.botB);
    $('pill-seed').textContent = log.seed;
    $('pill-hash').textContent = log.hash;
    $('replay-hashbar').innerHTML =
      '<div><div class="hb-k">DUEL SEED</div><div class="hb-v">' + esc(log.seed) + '</div></div>' +
      '<div><div class="hb-k">DUEL-LOG HASH</div><div class="hb-v gold">' + log.hash + '</div></div>' +
      '<div><div class="hb-k">MATCHUP</div><div class="hb-v" style="font-size:19px;color:' + botA.color + '">' + esc(botA.name) +
        ' <span style="color:#9fb0e8">vs</span> <span style="color:' + botB.color + '">' + esc(botB.name) + '</span></div></div>' +
      '<div><div class="hb-k">FINAL (BOTH LEGS)</div><div class="hb-v">' + log.totals.A + '–' + log.totals.B + '</div></div>' +
      '<div><div class="hb-k">RESULT</div><div class="hb-v" style="font-size:19px">' +
        (log.winner ? esc(botById(log.winner).name) + ' WINS' : 'DRAW') + '</div></div>';

    $('replay-stage').innerHTML =
      '<div class="panel-title">LEG ' + row.leg + ' · ORDER ' + (row.index + 1) + ' OF 30 · STEP ' + (state.replayStep + 1) + '/60</div>' +
      '<div class="vs"><div>' + robotSVG(botA, 'rpA') +
        '<div class="fighter-name" style="color:' + botA.color + ';font-size:16px">' + esc(botA.name) + '</div>' +
        gauge(row.capA, botA.color) + '<div class="cap-line">CAP <b>' + row.capA + '</b>/24 · SCORE <b>' + row.runA + '</b></div></div>' +
      '<div style="align-self:center"><div class="oc-label">ORDER #' + (row.index + 1) + '</div>' +
        '<div style="font-size:19px;white-space:nowrap;letter-spacing:1px">' + '📦'.repeat(row.size) + '</div>' +
        '<div class="oc-cell" style="margin-top:6px"><div class="k">CEILING</div><div class="v gold">' + row.ceiling + '</div></div>' +
        '<div class="oc-cell" style="margin-top:6px"><div class="k">COST</div><div class="v">' + row.cost + '</div></div></div>' +
      '<div>' + robotSVG(botB, 'rpB') +
        '<div class="fighter-name" style="color:' + botB.color + ';font-size:16px">' + esc(botB.name) + '</div>' +
        gauge(row.capB, botB.color) + '<div class="cap-line">CAP <b>' + row.capB + '</b>/24 · SCORE <b>' + row.runB + '</b></div></div></div>' +
      '<div style="display:flex;gap:10px;justify-content:center;margin-top:10px">' +
        bidCard(row.bidA, row.winnerBot === botA.id, botA.name + ' BID') +
        bidCard(row.bidB, row.winnerBot === botB.id, botB.name + ' BID') + '</div>';

    var seatNote = 'Seat A this leg: <b>' + esc(row.leg === 1 ? botA.name : botB.name) + '</b> (wins equal bids).';
    $('replay-why').innerHTML =
      '<div class="panel-title">WHY THIS ORDER WAS WON / LOST</div>' +
      '<h3>' + (row.winnerBot ? '★ ' + esc(botById(row.winnerBot).name) + ' takes order #' + (row.index + 1) : 'Nobody takes order #' + (row.index + 1)) + '</h3>' +
      '<p>' + esc(row.why) + '</p><p style="margin-top:8px">' + seatNote + '</p>' +
      '<div class="why-facts">' +
        '<div class="oc-cell"><div class="k">PROFIT BANKED</div><div class="v green">+' + row.profit + '</div></div>' +
        '<div class="oc-cell"><div class="k">RUNNING SCORE</div><div class="v">' + row.runA + '–' + row.runB + '</div></div>' +
        '<div class="oc-cell"><div class="k">' + esc(botA.name) + ' CAPACITY</div><div class="v">' + row.capA + '/24</div></div>' +
        '<div class="oc-cell"><div class="k">' + esc(botB.name) + ' CAPACITY</div><div class="v">' + row.capB + '/24</div></div>' +
      '</div>' +
      (function () {
        var an = Season.analyze(log);
        return '<div class="panel-title" style="margin-top:14px">REPLAY ANALYTICS — FULL 60 ORDERS</div>' +
          '<div class="why-facts">' +
          '<div class="oc-cell"><div class="k">TURNING POINT</div><div class="v gold">L' + an.turning.leg + ' #' + (an.turning.index + 1) + '</div></div>' +
          '<div class="oc-cell"><div class="k">BIGGEST SWING</div><div class="v">' + an.swing + ' PTS</div></div>' +
          '<div class="oc-cell"><div class="k">' + esc(botA.name) + ' EFFICIENCY</div><div class="v green">' + an.a.efficiency.toFixed(2) + '/U</div></div>' +
          '<div class="oc-cell"><div class="k">' + esc(botB.name) + ' EFFICIENCY</div><div class="v green">' + an.b.efficiency.toFixed(2) + '/U</div></div>' +
          '<div class="oc-cell"><div class="k">DEAD HEATS</div><div class="v">' + an.deadHeats + '</div></div>' +
          '<div class="oc-cell"><div class="k">UNCLAIMED</div><div class="v">' + an.unclaimed + '</div></div>' +
          '</div>';
      })() +
      '<p style="margin-top:12px" class="status-line">Determinism check: re-opening seed <b>' + esc(log.seed) +
      '</b> with these bots always rebuilds this exact log — hash <b>' + log.hash + '</b>.</p>';

    var html = '<table><tr><th>STEP</th><th>ORDER</th><th>SIZE</th><th>CEIL</th><th>' + esc(botA.name) + '</th><th>' + esc(botB.name) + '</th><th>WINNER</th><th>SCORE</th></tr>';
    state.replayRows.forEach(function (r, i) {
      html += '<tr class="clickable' + (i === state.replayStep ? ' now' : '') + '" data-step="' + i + '">' +
        '<td>' + (i + 1) + '</td><td>L' + r.leg + ' #' + (r.index + 1) + '</td><td>' + r.size + 'u</td><td>' + r.ceiling + '</td>' +
        '<td>' + (r.bidA.bid == null ? 'PASS' : r.bidA.bid) + '</td><td>' + (r.bidB.bid == null ? 'PASS' : r.bidB.bid) + '</td>' +
        '<td style="color:' + (r.winnerBot ? botById(r.winnerBot).color : '#9fb0e8') + ';font-weight:800">' +
          (r.winnerBot ? esc(botById(r.winnerBot).name.split(' ')[0]) + ' +' + r.profit : '—') + '</td>' +
        '<td>' + r.runA + '–' + r.runB + '</td></tr>';
    });
    $('replay-table').innerHTML = html + '</table>';
    Array.prototype.forEach.call($('replay-table').querySelectorAll('tr[data-step]'), function (tr) {
      tr.addEventListener('click', function () { state.replayStep = Number(tr.getAttribute('data-step')); renderReplay(); });
    });
    var nowRow = $('replay-table').querySelector('tr.now');
    if (nowRow) {
      var wrap = $('replay-table');
      wrap.scrollTop = Math.max(0, nowRow.offsetTop - wrap.clientHeight / 2);
    }
    $('rp-scrub').value = state.replayStep;
    $('rp-pos').textContent = 'Step ' + (state.replayStep + 1) + '/60 · leg ' + row.leg + ' order ' + (row.index + 1);
    ticker(commentary(row, botA, botB, log));
  }

  // ---------------- league ----------------
  function runLeague(seed) {
    state.league = Engine.runLeague(seed);
    state.bracket = Engine.runBracket(seed, state.league.rows);
    state.season = {
      seed: String(seed),
      circuits: Season.runCircuits(seed, state.league.rows),
      divisions: Season.divisions(state.league.rows),
      playoff: Season.runPlayoff(seed, state.league.rows),
      elo: Season.eloRatings(state.league),
      awards: Season.awards(state.league)
    };
    renderLeague();
    renderSeason();
  }
  function matchCard(m) {
    function line(bot, score, isWin) {
      return '<div class="m-line' + (isWin ? ' win' : '') + '"><span style="color:' + bot.color + '">' +
        esc(bot.name) + '</span><span>' + score + '</span></div>';
    }
    return '<div class="match"><div class="m-round">' + m.round +
      (m.draw ? ' · DRAW, HIGHER SEED ADVANCES' : '') + ' · #' + m.hash.slice(0, 6) + '</div>' +
      line(m.a, m.totals.A, m.winner.id === m.a.id) +
      line(m.b, m.totals.B, m.winner.id === m.b.id) + '</div>';
  }
  function renderSeason() {
    if (!state.season || !$('season-stats')) return;
    var sn = state.season, c = Season.census();
    $('season-stats').innerHTML =
      '<div class="stat-card"><div class="v">' + c.bots + '</div><div class="k">BOTS</div></div>' +
      '<div class="stat-card"><div class="v">' + c.leagueDuels + '</div><div class="k">LEAGUE DUELS</div></div>' +
      '<div class="stat-card"><div class="v">' + fmt(c.leagueOrders) + '</div><div class="k">LEAGUE ORDERS</div></div>' +
      '<div class="stat-card"><div class="v">' + c.circuitDuels + '</div><div class="k">CIRCUIT DUELS · 6 ARENAS</div></div>' +
      '<div class="stat-card"><div class="v">' + esc(sn.playoff.champion.name) + '</div><div class="k">PLAYOFF CHAMPION · 16 BOTS · 15 MATCHES</div></div>';
    $('circuits-wrap').innerHTML = '<div class="panel-title">SIX ARENA CIRCUITS — SEEDED 8-BOT POOLS · 28 DUELS EACH</div>' +
      '<div class="circuit-grid">' + sn.circuits.map(function (res) {
        var top = res.rows.slice(0, 4).map(function (r) {
          return '<div class="circuit-row"><span>' + r.rank + '</span>' +
            '<b style="color:' + r.bot.color + '">' + esc(r.bot.name) + '</b>' +
            '<span>' + r.points + ' pts</span></div>';
        }).join('');
        return '<div class="circuit-card" style="border-top:4px solid ' + res.circuit.color + '">' +
          '<h3 style="color:' + res.circuit.color + '">' + esc(res.circuit.name) + '</h3>' +
          '<div class="circuit-tag">' + esc(res.circuit.tag.toUpperCase()) + '</div>' +
          '<p>' + esc(res.circuit.blurb) + '</p>' + top +
          '<div class="circuit-champ">👑 ' + esc(res.champion.name) + '</div></div>';
      }).join('') + '</div>';
    $('divisions-wrap').innerHTML = '<div class="panel-title">FOUR DIVISIONS — SNAKE-DRAFTED FROM LEAGUE RANK</div>' +
      sn.divisions.map(function (d) {
        return '<div class="division"><h4 style="color:' + d.color + '">' + esc(d.name) + '</h4>' +
          d.rows.map(function (r) {
            return '<div class="division-row"><span>#' + r.rank + '</span>' +
              '<b style="color:' + r.bot.color + '">' + esc(r.bot.name) + '</b>' +
              '<span>' + r.points + ' pts</span></div>';
          }).join('') + '</div>';
      }).join('');
    $('elo-wrap').innerHTML = '<div class="panel-title">ELO RATINGS — WALKED THROUGH ALL ' + c.leagueDuels + ' FIXTURES</div>' +
      sn.elo.slice(0, 10).map(function (e, i) {
        return '<div class="elo-row"><span>' + (i + 1) + '</span>' +
          '<b style="color:' + e.bot.color + '">' + esc(e.bot.name) + '</b>' +
          '<span class="elo-num">' + e.rating + '</span></div>';
      }).join('');
    $('playoff-wrap').innerHTML = '<div class="panel-title">CHAMPIONSHIP PLAYOFF — TOP 16 SEEDS · 15 MATCHES</div>' +
      '<div class="bracket-round r16">' + sn.playoff.r16.map(matchCard).join('') + '</div>' +
      '<div class="bracket-round">' + sn.playoff.qf.map(matchCard).join('') + '</div>' +
      '<div class="bracket-round sf">' + sn.playoff.sf.map(matchCard).join('') + '</div>' +
      '<div class="bracket-round f">' + matchCard(sn.playoff.final) + '</div>' +
      '<div class="champion">👑 ' + esc(sn.playoff.champion.name) + ' — season champion</div>';
    $('awards-wrap').innerHTML = '<div class="panel-title">SEASON AWARDS — COMPUTED, NOT VOTED</div>' +
      sn.awards.map(function (a) {
        return '<div class="award-row"><span class="award-name">' + esc(a.name) + '</span>' +
          '<b style="color:' + a.bot.bot.color + '">' + esc(a.bot.bot.name) + '</b>' +
          '<span>' + esc(a.detail) + '</span></div>';
      }).join('');
  }
  function renderLeague() {
    var lg = state.league, c = Engine.census();
    var champ = lg.rows[0];
    $('league-stats').innerHTML =
      '<div class="stat-card"><div class="v">' + c.bots + '</div><div class="k">BOTS</div></div>' +
      '<div class="stat-card"><div class="v">' + lg.duels + '</div><div class="k">DUELS (' + c.pairings + ' PAIRS × 2 SEATS)</div></div>' +
      '<div class="stat-card"><div class="v">' + fmt(lg.orders) + '</div><div class="k">ORDERS PLAYED</div></div>' +
      '<div class="stat-card"><div class="v">' + esc(champ.bot.name) + '</div><div class="k">LEAGUE CHAMPION · ' + champ.points + ' PTS</div></div>' +
      '<div class="stat-card"><div class="v">' + esc(state.bracket.champion.name) + '</div><div class="k">KNOCKOUT CHAMPION</div></div>';

    var html = '<div class="panel-title">SEASON TABLE · SEED ' + esc(lg.seed) + ' · 3 PTS WIN / 1 DRAW · EACH PAIR IN BOTH SEAT ORDERS</div>' +
      '<table><tr><th>#</th><th>BOT</th><th>P</th><th>W</th><th>D</th><th>L</th><th>PTS</th><th>AVG SCORE</th><th>DIFF</th><th>FORM</th></tr>';
    lg.rows.forEach(function (r) {
      html += '<tr class="' + (r.rank <= 3 ? 'podium-' + r.rank : '') + '">' +
        '<td><span class="rank-badge">' + r.rank + '</span></td>' +
        '<td class="bot-cell"><span class="dot" style="background:' + r.bot.color + ';color:' + r.bot.color + '"></span>' +
          '<span style="color:' + r.bot.color + '">' + esc(r.bot.name) + '</span> <span style="color:#9fb0e8;font-weight:600;font-size:11px">' + esc(r.bot.archetype) + '</span></td>' +
        '<td>' + r.played + '</td><td>' + r.wins + '</td><td>' + r.draws + '</td><td>' + r.losses + '</td>' +
        '<td style="font-weight:900;font-size:16px;color:#ffd23f">' + r.points + '</td>' +
        '<td>' + r.avgScore.toFixed(1) + '</td><td>' + (r.diff > 0 ? '+' : '') + r.diff + '</td>' +
        '<td class="form">' + r.form.map(function (f) { return '<span class="' + f + '">' + f + '</span>'; }).join('') + '</td></tr>';
    });
    $('league-table-wrap').innerHTML = html + '</table>';

    var bots = Bots.BOTS;
    var mh = '<div class="panel-title">HEAD-TO-HEAD — LEAGUE POINTS TAKEN FROM EACH RIVAL (MAX 6)</div><table><tr><th></th>' +
      bots.map(function (b) { return '<th title="' + esc(b.name) + '" style="color:' + b.color + '">' + esc(b.name.slice(0, 3)) + '</th>'; }).join('') + '</tr>';
    bots.forEach(function (b) {
      mh += '<tr><th style="text-align:left;color:' + b.color + '">' + esc(b.name.slice(0, 3)) + '</th>' + bots.map(function (o) {
        if (b.id === o.id) return '<td style="background:#05081a">·</td>';
        var v = lg.matrix[b.id][o.id];
        var bg = v >= 6 ? '#065f46' : v >= 4 ? '#14532d' : v >= 3 ? '#713f12' : v >= 1 ? '#7f1d2d' : '#450a0a';
        return '<td class="cell" style="background:' + bg + '" title="' + esc(b.name) + ' took ' + v + ' pts from ' + esc(o.name) + '">' + v + '</td>';
      }).join('') + '</tr>';
    });
    $('matrix-wrap').innerHTML = mh + '</table>';

    function matchHTML(m) {
      function line(bot, score, isWin) {
        return '<div class="m-line' + (isWin ? ' win' : '') + '"><span style="color:' + bot.color + '">' + esc(bot.name) + '</span><span>' + score + '</span></div>';
      }
      return '<div class="match"><div class="m-round">' + m.round + (m.draw ? ' · DRAW, HIGHER SEED ADVANCES' : '') + ' · #' + m.hash.slice(0, 6) + '</div>' +
        line(m.a, m.totals.A, m.winner.id === m.a.id) + line(m.b, m.totals.B, m.winner.id === m.b.id) + '</div>';
    }
    $('bracket-wrap').innerHTML = '<div class="panel-title">KNOCKOUT BRACKET — TOP 8 SEEDS</div>' +
      '<div class="bracket-round">' + state.bracket.qf.map(matchHTML).join('') + '</div>' +
      '<div class="bracket-round sf">' + state.bracket.sf.map(matchHTML).join('') + '</div>' +
      '<div class="bracket-round f">' + matchHTML(state.bracket.final) + '</div>' +
      '<div class="champion">👑 ' + esc(state.bracket.champion.name) + ' — knockout champion</div>';
    ticker(['<b>LEAGUE</b> season seed <b>' + esc(lg.seed) + '</b>', '<b>' + esc(champ.bot.name) + '</b> tops the table with <b>' + champ.points + ' pts</b>',
      '<b>' + lg.duels + ' duels</b> · <b>' + fmt(lg.orders) + ' orders</b>', 'Knockout crown: <b>' + esc(state.bracket.champion.name) + '</b>']);
  }

  // ---------------- version lab ----------------
  function runCompare(xId, yId, baseSeed) {
    var opponents = [botById('night'), botById('vault'), botById('viper')];
    var seeds = [baseSeed, String(Number(baseSeed) + 101 || 202), String(Number(baseSeed) + 202 || 303)];
    state.compare = Engine.compareVersions(botById(xId), botById(yId), opponents, seeds);
    renderCompare();
  }
  function renderCompare() {
    var cmp = state.compare, X = cmp.botX, Y = cmp.botY;
    var verdict = cmp.totalDiff > 0
      ? '<b style="color:' + Y.color + '">' + esc(Y.name) + '</b> is the better version'
      : cmp.totalDiff < 0 ? '<b style="color:' + X.color + '">' + esc(X.name) + '</b> stays ahead'
      : 'Dead even — ship either';
    $('compare-summary').innerHTML = '<div class="verdict-bar">' +
      '<div><div class="panel-title" style="margin:0">TOTAL DIFF (Y − X) · 3 OPPONENTS · SAME SEEDS</div>' +
      '<div class="big">' + (cmp.totalDiff > 0 ? '+' : '') + cmp.totalDiff + ' pts</div></div>' +
      '<div class="txt">' + verdict + ' across the same three opponents on identical seeds.<br>' +
      '<b>' + cmp.changedCount + ' of 180 orders</b> changed outcome between versions — every one is listed.</div></div>';

    $('compare-cards').innerHTML = cmp.perOpponent.map(function (p) {
      var max = Math.max(p.xTotal, p.yTotal, p.xOppTotal, p.yOppTotal, 1);
      function bar(bot, total, oppTotal) {
        return '<div class="cmp-bar-row"><span style="color:' + bot.color + '">' + esc(bot.name) + '</span>' +
          '<div class="bar-track"><div class="bar-fill" style="width:' + (total / max * 100).toFixed(1) + '%;background:linear-gradient(90deg,' + bot.color2 + ',' + bot.color + ')"></div></div>' +
          '<span>' + total + ' <span style="color:#9fb0e8">vs ' + oppTotal + '</span></span></div>';
      }
      return '<div class="cmp-card"><div class="cmp-head"><span class="opp">vs <span style="color:' + p.opponent.color + '">' +
        esc(p.opponent.name) + '</span></span><span class="seed">seed ' + esc(p.seed) + ' · logs ' + p.logX.hash.slice(0, 6) + ' / ' + p.logY.hash.slice(0, 6) + '</span></div>' +
        '<div class="cmp-bars">' + bar(X, p.xTotal, p.xOppTotal) + bar(Y, p.yTotal, p.yOppTotal) + '</div>' +
        '<div class="cmp-diff">Diff <span class="' + (p.diff > 0 ? 'pos' : p.diff < 0 ? 'neg' : '') + '">' +
        (p.diff > 0 ? '+' : '') + p.diff + ' pts</span> · ' + p.changed.length + ' orders changed</div></div>';
    }).join('');

    var rows = [];
    cmp.perOpponent.forEach(function (p) {
      p.changed.forEach(function (ch) { rows.push({ opp: p.opponent, ch: ch }); });
    });
    rows.sort(function (a, b) { return Math.abs(b.ch.swing) - Math.abs(a.ch.swing); });
    var html = '<table><tr><th>VS</th><th>ORDER</th><th>SIZE/CEIL</th><th>' + esc(X.name) + ' BID → PROFIT</th><th>' +
      esc(Y.name) + ' BID → PROFIT</th><th>SWING</th></tr>';
    rows.slice(0, 60).forEach(function (r) {
      var ch = r.ch;
      html += '<tr><td style="color:' + r.opp.color + ';font-weight:800">' + esc(r.opp.name) + '</td>' +
        '<td>L' + ch.leg + ' #' + (ch.index + 1) + '</td><td>' + ch.size + 'u ≤' + ch.ceiling + '</td>' +
        '<td>' + (ch.xBid == null ? 'PASS' : ch.xBid) + ' → ' + (ch.xWon ? '<b class="pos">+' + ch.xProfit + '</b>' : '0') + '</td>' +
        '<td>' + (ch.yBid == null ? 'PASS' : ch.yBid) + ' → ' + (ch.yWon ? '<b class="pos">+' + ch.yProfit + '</b>' : '0') + '</td>' +
        '<td class="' + (ch.swing > 0 ? 'pos' : ch.swing < 0 ? 'neg' : '') + '" style="font-weight:900">' +
        (ch.swing > 0 ? '+' : '') + ch.swing + '</td></tr>';
    });
    $('compare-changed').innerHTML = html + '</table>' +
      (rows.length > 60 ? '<div class="status-line" style="margin-top:6px">Showing the 60 biggest swings of ' + rows.length + ' changed orders.</div>' : '');
    ticker(['<b>VERSION LAB</b>', '<b>' + esc(X.name) + '</b> vs <b>' + esc(Y.name) + '</b> on identical seeds',
      'Diff <b>' + (cmp.totalDiff > 0 ? '+' : '') + cmp.totalDiff + ' pts</b>', '<b>' + cmp.changedCount + ' orders</b> changed outcome']);
  }

  // ---------------- bots gallery ----------------
  function renderBots() {
    $('bot-grid').innerHTML = Bots.BOTS.map(function (bot) {
      var stats = ['aggression', 'margin', 'patience', 'adaptivity'].map(function (k) {
        return '<div class="stat-row"><span>' + k.toUpperCase() + '</span>' +
          '<div class="bar-track"><div class="bar-fill" style="width:' + bot.stats[k] + '%;background:linear-gradient(90deg,' + bot.color2 + ',' + bot.color + ')"></div></div>' +
          '<span class="num">' + bot.stats[k] + '</span></div>';
      }).join('');
      return '<div class="bot-card" data-bot="' + bot.id + '" style="border-top:4px solid ' + bot.color + '">' +
        robotSVG(bot, 'card') +
        '<h3 style="color:' + bot.color + '">' + esc(bot.name) + '</h3>' +
        '<div class="arch">' + esc(bot.title.toUpperCase()) + ' · ' + esc(bot.archetype.toUpperCase()) + '</div>' +
        '<div class="motto">“' + esc(bot.motto) + '”</div>' +
        '<div class="strat">' + esc(bot.strategy) + '</div>' + stats + '</div>';
    }).join('');
    Array.prototype.forEach.call($('bot-grid').querySelectorAll('.bot-card'), function (card) {
      card.addEventListener('click', function () {
        showScreen('arena');
        newDuel(card.getAttribute('data-bot'), $('sel-b').value === card.getAttribute('data-bot') ? 'taktik' : $('sel-b').value, $('inp-seed').value, 39);
      });
    });
  }

  // ---------------- developer ----------------
  var IFACE = [
    '// A bot: visible state in, integer bid or null (pass) out.',
    'function myBot(state) {',
    '  // state.order        { size: 1..5, ceiling: 8..28 }',
    '  // state.cost         3 * size  (bid must be ABOVE this)',
    '  // state.capacityLeft own remaining capacity (starts 24)',
    '  // state.orderIndex   0..29   state.ordersLeft  incl. this one',
    '  // state.leg          1 | 2   state.seat  "A" (tie priority) | "B"',
    '  // state.score / state.opponentScore   running duel totals',
    '  // state.history      revealed orders this leg, own point of view:',
    '  //                    [{ size, ceiling, myBid, oppBid,',
    '  //                       winner: "me"|"opp"|"none", profit }]',
    '  // state.random       deterministic [0,1) from the duel seed',
    '  // state.seed         the duel seed (string)',
    '  if (state.order.size > state.capacityLeft) return null;',
    '  var density = (state.order.ceiling - state.cost) / state.order.size;',
    '  if (density < 1.2) return null;              // pass thin orders',
    '  return state.cost + 2;                       // snipe the rich ones',
    '}'
  ].join('\n');
  function renderDev() {
    $('iface-code').textContent = IFACE;
    if (!$('custom-code').value) {
      $('custom-code').value = 'function (state) {\n  if (state.order.size > state.capacityLeft) return null;\n' +
        '  var density = (state.order.ceiling - state.cost) / state.order.size;\n' +
        '  if (density < 1.0) return null;\n  return state.cost + 2;\n}';
    }
  }
  function refreshSelects() {
    var options = allBots().map(function (b) {
      return '<option value="' + b.id + '">' + esc(b.name) + ' — ' + esc(b.archetype) + '</option>';
    }).join('');
    ['sel-a', 'sel-b', 'rp-a', 'rp-b', 'cmp-x', 'cmp-y'].forEach(function (id) {
      var el = $(id), keep = el.value;
      el.innerHTML = options;
      if (keep) el.value = keep;
    });
  }

  // ---------------- navigation ----------------
  function showScreen(name) {
    state.screen = name;
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (t) {
      t.classList.toggle('active', t.getAttribute('data-screen') === name);
    });
    Array.prototype.forEach.call(document.querySelectorAll('.screen'), function (s) {
      s.classList.toggle('active', s.id === 'screen-' + name);
    });
    if (name === 'arena') renderArena();
    if (name === 'replay') renderReplay();
    if (name === 'league') renderLeague();
    if (name === 'season') renderSeason();
    if (name === 'compare') renderCompare();
  }

  // ---------------- wiring ----------------
  function init() {
    renderStrip();
    refreshSelects();
    $('sel-a').value = 'vault'; $('sel-b').value = 'oracle';
    $('rp-a').value = 'vault'; $('rp-b').value = 'oracle';
    $('cmp-x').value = 'taktik'; $('cmp-y').value = 'oracle';
    newDuel('vault', 'oracle', '116', 39);
    openReplay('vault', 'oracle', '116', 39);
    runLeague('20261222');
    runCompare('taktik', 'oracle', '101');
    renderBots();
    renderDev();

    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (t) {
      t.addEventListener('click', function () { showScreen(t.getAttribute('data-screen')); });
    });
    $('btn-new').addEventListener('click', function () { newDuel($('sel-a').value, $('sel-b').value, $('inp-seed').value || '777', 0); });
    $('sel-a').addEventListener('change', function () { newDuel($('sel-a').value, $('sel-b').value, $('inp-seed').value || '777', state.step); });
    $('sel-b').addEventListener('change', function () { newDuel($('sel-a').value, $('sel-b').value, $('inp-seed').value || '777', state.step); });
    $('btn-play').addEventListener('click', togglePlay);
    $('btn-fwd').addEventListener('click', function () { stopPlay(); setStep(state.step + 1); });
    $('btn-back').addEventListener('click', function () { stopPlay(); setStep(state.step - 1); });
    $('btn-end').addEventListener('click', function () { stopPlay(); setStep(59); });
    $('scrub').addEventListener('input', function () { stopPlay(); setStep(Number($('scrub').value)); });
    $('sel-speed').addEventListener('change', function () { if (state.playing) { stopPlay(); togglePlay(); } });

    $('rp-open').addEventListener('click', function () { openReplay($('rp-a').value, $('rp-b').value, $('rp-seed').value || '777', 0); });
    $('rp-fwd').addEventListener('click', function () { state.replayStep = Math.min(59, state.replayStep + 1); renderReplay(); });
    $('rp-back').addEventListener('click', function () { state.replayStep = Math.max(0, state.replayStep - 1); renderReplay(); });
    $('rp-scrub').addEventListener('input', function () { state.replayStep = Number($('rp-scrub').value); renderReplay(); });

    $('lg-run').addEventListener('click', function () { runLeague($('lg-seed').value || '20261222'); });
    $('sn-run').addEventListener('click', function () { runLeague($('sn-seed').value || '20261222'); });
    $('cmp-run').addEventListener('click', function () { runCompare($('cmp-x').value, $('cmp-y').value, $('cmp-seed').value || '101'); });

    $('dev-export').addEventListener('click', function () {
      $('dev-json').value = Engine.exportLog(state.duel);
      $('dev-status').innerHTML = 'Exported duel seed <b>' + esc(state.duel.seed) + '</b> · hash <b>' + state.duel.hash + '</b> · ' +
        $('dev-json').value.length + ' characters.';
    });
    $('dev-download').addEventListener('click', function () {
      if (!$('dev-json').value) $('dev-export').click();
      var blob = new Blob([$('dev-json').value], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'botarena-duel-' + state.duel.seed + '-' + state.duel.hash + '.json';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 500);
    });
    $('dev-import').addEventListener('click', function () {
      try {
        var res = Engine.importLog($('dev-json').value);
        $('dev-status').innerHTML = res.hashOk
          ? '✅ Import verified: hash <b>' + res.log.hash + '</b> recomputes exactly. Opening in Replay…'
          : '⚠️ Hash mismatch: log says <b>' + esc(res.log.hash) + '</b>, recomputed <b>' + res.recomputed + '</b>. Opening anyway.';
        openReplay(res.log.botA, res.log.botB, res.log.seed, 0, res.log);
        showScreen('replay');
      } catch (err) {
        $('dev-status').textContent = 'Import failed: ' + err.message;
      }
    });
    $('custom-add').addEventListener('click', function () {
      try {
        var fn = new Function('return (' + $('custom-code').value + ');')();
        if (typeof fn !== 'function') throw new Error('code must evaluate to a function');
        var name = ($('custom-name').value || 'MY-BOT').toUpperCase();
        var id = 'custom-' + (customBots.length + 1);
        customBots.push({
          id: id, name: name, title: 'Your Contender', archetype: 'Custom',
          color: '#2ee6ff', color2: '#155eef', motto: 'Fresh from the developer page.',
          strategy: 'Custom bot registered in this session.', bid: fn,
          stats: { aggression: 50, margin: 50, patience: 50, adaptivity: 50 },
          robot: { antenna: 'dish', eyes: 'visor', emblem: 'gear' }
        });
        refreshSelects();
        $('custom-status').innerHTML = '✅ <b>' + esc(name) + '</b> registered — find it in the Arena selects.';
        showScreen('arena');
        newDuel(id, 'taktik', $('inp-seed').value || '777', 0);
      } catch (err) {
        $('custom-status').textContent = 'Register failed: ' + err.message;
      }
    });

    // Staged screenshots: ?shot=1..4 renders real states of the real app.
    var shot = new URLSearchParams(location.search).get('shot');
    if (shot) document.body.classList.add('shot');
    if (shot === '1') { showScreen('arena'); newDuel('vault', 'oracle', '116', 39); }
    if (shot === '2') { openReplay('marge', 'oracle', '12345', 43); showScreen('replay'); }
    if (shot === '3') { runLeague('20261222'); showScreen('season'); }
    if (shot === '4') { runLeague('20261222'); showScreen('league'); }
  }

  // Test / automation surface: the same functions the UI drives.
  window.__botarena = {
    census: Season.census,
    bots: Bots.BOTS,
    runDuel: function (a, b, seed) { return Engine.runDuel(botById(a), botById(b), seed); },
    newDuel: newDuel, setStep: setStep, showScreen: showScreen,
    openReplay: openReplay, runLeague: runLeague, runCompare: runCompare,
    state: state, engine: Engine, season: Season
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

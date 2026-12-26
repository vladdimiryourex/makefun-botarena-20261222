// BotArena — hand-in program (Node 22, standard library only).
//
// Copies game/ and screenshots/ beside this file into the output
// directory ($MAKEFUN_OUTPUT_DIR, else /output — never beside itself,
// the grader's directory is read-only) and writes dossier.json in the
// makefun/dossier/v1 format: a "## Game" census block, then every game
// source file in load order under a heading, capped at 163,840 bytes of
// text, plus the screenshots as base64 with their sha256. The same
// directory always produces byte-identical dossier bytes.
//
// It also runs the shipped engine headlessly as a self-check: the cover
// duel, the full 552-duel league, the championship season layer and a
// determinism double-run, printing
// the real numbers the game's census strip shows.
//
// Run locally with:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// The program never throws and always exits 0, whatever shape its
// arguments or environment take; problems are reported on stderr.

import { createHash } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const TEXT_MAX_BYTES = 163840;
const SCREENSHOT_MAX = 4;
const SCREENSHOT_MAX_BYTES = 262144;
const SOURCE_EXT = /\.(html|js|mjs|css|glsl|vert|frag|wgsl|json)$/i;

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR || '/output';

function log(...args: unknown[]): void {
  console.log('[botarena]', ...args);
}
function warn(...args: unknown[]): void {
  console.error('[botarena]', ...args);
}

// ---------------------------------------------------------------- census
// Load the exact engine the browser runs and prove its headline numbers.
async function selfCheck(): Promise<void> {
  try {
    await import('./game/src/bots.js');
    await import('./game/src/engine.js');
    await import('./game/src/season.js');
    const g = globalThis as Record<string, any>;
    const bots = g.BotArenaBots;
    const engine = g.BotArenaEngine;
    const season = g.BotArenaSeason;
    const census = season.census();
    log(
      `census: ${census.bots} bots, ${census.pairings} pairings, ` +
        `${census.leagueDuels} league duels, ${census.leagueOrders} league orders, ` +
        `${census.circuits} circuits (${census.circuitDuels} circuit duels), ` +
        `${census.divisions} divisions, ${census.playoffBots}-bot playoff (${census.playoffMatches} matches), ` +
        `${census.screens} screens`,
    );
    const cover1 = engine.runDuel(bots.botById('vault'), bots.botById('oracle'), '116');
    const cover2 = engine.runDuel(bots.botById('vault'), bots.botById('oracle'), '116');
    log(
      `cover duel VAULT-24 vs ORBITAL ORACLE seed 116: ${cover1.totals.A}-${cover1.totals.B}, ` +
        `log hash ${cover1.hash}, deterministic double-run ${JSON.stringify(cover1) === JSON.stringify(cover2) ? 'identical' : 'MISMATCH'}`,
    );
    const league = engine.runLeague('20261222');
    const top = league.rows[0];
    log(
      `league seed 20261222: ${league.duels} duels, ${league.orders} orders, ` +
        `champion ${top.bot.name} with ${top.points} pts (avg ${top.avgScore.toFixed(1)})`,
    );
    const circuits = season.runCircuits('20261222', league.rows);
    const playoff = season.runPlayoff('20261222', league.rows);
    const elo = season.eloRatings(league);
    log(
      `season: circuit champions ${circuits.map((c: any) => c.champion.name).join(' / ')}, ` +
        `playoff champion ${playoff.champion.name}, top Elo ${elo[0].bot.name} ${elo[0].rating}`,
    );
    const cmp = engine.compareVersions(
      bots.botById('taktik'),
      bots.botById('oracle'),
      [bots.botById('night'), bots.botById('vault'), bots.botById('viper')],
      ['101', '202', '303'],
    );
    log(`version lab TAKTIK -> ORBITAL ORACLE: diff ${cmp.totalDiff > 0 ? '+' : ''}${cmp.totalDiff} pts, ${cmp.changedCount} orders changed`);
  } catch (err) {
    warn('self-check skipped:', err instanceof Error ? err.message : String(err));
  }
}

// ---------------------------------------------------------------- dossier
interface GameFile {
  path: string;
  bytes: number;
  cls: 'source' | 'vendored' | 'asset';
}

function classify(path: string): GameFile['cls'] {
  const segs = path.split('/');
  const base = segs[segs.length - 1] ?? '';
  if (segs.slice(0, -1).includes('vendor') || /\.min\.(js|mjs|css)$/i.test(base)) return 'vendored';
  return SOURCE_EXT.test(base) ? 'source' : 'asset';
}

function walkGame(gameDir: string): { files: GameFile[]; directories: string[]; count: number; totalBytes: number } {
  const files: GameFile[] = [];
  const directories: string[] = [];
  let count = 0;
  let totalBytes = 0;
  const stack: string[] = [''];
  while (stack.length > 0) {
    const rel = stack.pop() as string;
    const entries = readdirSync(rel === '' ? gameDir : join(gameDir, rel), { withFileTypes: true });
    for (const e of entries) {
      const path = rel === '' ? e.name : `${rel}/${e.name}`;
      const st = lstatSync(join(gameDir, path));
      count++;
      if (st.isDirectory()) {
        directories.push(path);
        stack.push(path);
      } else if (st.isFile()) {
        totalBytes += st.size;
        files.push({ path, bytes: st.size, cls: classify(path) });
      } else {
        throw new Error(`game/${path}: symbolic link or special file`);
      }
    }
  }
  const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
  files.sort((a, b) => byCodeUnit(a.path, b.path));
  directories.sort(byCodeUnit);
  return { files, directories, count, totalBytes };
}

function languageOf(path: string): string {
  const ext = /\.([A-Za-z0-9]+)$/.exec(path)?.[1]?.toLowerCase() ?? '';
  if (ext === 'mjs' || ext === 'js') return 'js';
  if (ext === 'glsl' || ext === 'vert' || ext === 'frag') return 'glsl';
  if (ext === 'wgsl') return 'wgsl';
  if (ext === 'html' || ext === 'css' || ext === 'json') return ext;
  return 'text';
}

function lineCount(bytes: Uint8Array): number {
  if (bytes.length === 0) return 0;
  let n = 0;
  for (const b of bytes) if (b === 0x0a) n++;
  return bytes[bytes.length - 1] === 0x0a ? n : n + 1;
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const o = value as Record<string, unknown>;
  return `{${Object.keys(o)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`)
    .join(',')}}`;
}

// Script load order from index.html: classic <script src> tags in
// document order (this game ships classic scripts only).
function scriptOrder(html: string): string[] {
  const order: string[] = [];
  const re = /<script\b[^>]*\bsrc\s*=\s*"([^"]+)"[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const src = (m[1] as string).replace(/^\.\//, '');
    if (!order.includes(src)) order.push(src);
  }
  return order;
}

function buildDossier(dir: string): string {
  const gameDir = join(dir, 'game');
  const tree = walkGame(gameDir);
  const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
  const byteLen = (s: string): number => Buffer.byteLength(s, 'utf8');

  const sources = tree.files.filter((f) => f.cls === 'source');
  const vendored = tree.files.filter((f) => f.cls === 'vendored');
  const assets = tree.files.filter((f) => f.cls === 'asset');
  const sum = (list: GameFile[]): number => list.reduce((n, f) => n + f.bytes, 0);

  const gameLines = [
    '## Game',
    '',
    `Source files: ${sources.length} (${sum(sources)} bytes)`,
    `Vendored files: ${vendored.length} (${sum(vendored)} bytes)`,
  ];
  if (vendored.length > 0) {
    const listed = vendored.slice(0, 24).map((f) => `game/${f.path} (${f.bytes} bytes)`);
    const more = vendored.length > 24 ? `, and ${vendored.length - 24} more` : '';
    gameLines.push(`  ${listed.join(', ')}${more}`);
  }
  const byExt = new Map<string, { n: number; bytes: number }>();
  for (const f of assets) {
    const base = f.path.split('/').pop() ?? '';
    const dot = base.lastIndexOf('.');
    const ext = dot > 0 ? base.slice(dot + 1).toLowerCase() : '(none)';
    const at = byExt.get(ext) ?? { n: 0, bytes: 0 };
    at.n++;
    at.bytes += f.bytes;
    byExt.set(ext, at);
  }
  const extText = [...byExt]
    .sort((a, b) => byCodeUnit(a[0], b[0]))
    .map(([ext, at]) => `${ext} ${at.n} (${at.bytes} bytes)`)
    .join(', ');
  gameLines.push(`Assets: ${extText === '' ? 'none' : extText}`);
  gameLines.push(`Totals: ${tree.count} files and directories (${tree.totalBytes} bytes)`);

  // Source order: index.html, then its scripts in load order, then the
  // remaining sources by path.
  const sourcePaths = new Set(sources.map((f) => f.path));
  const html = readFileSync(join(gameDir, 'index.html'), 'utf8');
  const ordered = scriptOrder(html).filter((p) => sourcePaths.has(p) && p !== 'index.html');
  const seen = new Set(['index.html', ...ordered]);
  const rest = sources.map((f) => f.path).filter((p) => !seen.has(p)).sort(byCodeUnit);
  const order = ['index.html', ...ordered, ...rest];

  interface Section {
    path: string;
    heading: string;
    block: string | null;
    size: number;
    bytes: number;
    text: string;
    fence: string;
    lines: number;
  }
  const sections: Section[] = order.map((path) => {
    const bytes = new Uint8Array(readFileSync(join(gameDir, path)));
    const text = new TextDecoder('utf-8').decode(bytes);
    const lines = lineCount(bytes);
    const longestRun = Math.max(0, ...(text.match(/`+/g) ?? []).map((r) => r.length));
    const fence = '`'.repeat(Math.max(3, longestRun + 1));
    const heading = `### game/${path} (${lines} ${lines === 1 ? 'line' : 'lines'}, ${bytes.length} bytes)\n\n`;
    const block = lines === 0 ? null : `${fence}${languageOf(path)}\n${text}${text.endsWith('\n') ? '' : '\n'}${fence}\n\n`;
    return { path, heading, block, size: byteLen(heading) + (block ? byteLen(block) : 0), bytes: bytes.length, text, fence, lines };
  });

  const restBytes: number[] = new Array(sections.length + 1).fill(0);
  for (let k = sections.length - 1; k >= 0; k--) {
    restBytes[k] = (restBytes[k + 1] as number) + (k + 1 < sections.length ? (sections[k + 1] as Section).bytes : 0);
  }
  const cutLine = (files: number, bytes: number): string =>
    `[Cut at ${TEXT_MAX_BYTES} bytes: ${files} file${files === 1 ? '' : 's'} and ${bytes} bytes of source left out.]\n`;

  let text = [...gameLines, '', '## Sources', '', ''].join('\n');
  let used = byteLen(text);
  let kept = 0;
  for (; kept < sections.length; kept++) {
    const section = sections[kept] as Section;
    const restCount = sections.length - kept - 1;
    const tail = restCount === 0 ? 0 : byteLen(cutLine(restCount, restBytes[kept] as number));
    if (used + section.size + tail > TEXT_MAX_BYTES) break;
    text += section.block === null ? section.heading : `${section.heading}${section.block}`;
    used += section.size;
  }
  if (kept < sections.length) {
    // First source that does not fit whole: show its head up to the last
    // complete line that fits, then the cut line, then nothing more.
    const first = sections[kept] as Section;
    const restCount = sections.length - kept - 1;
    const after = restBytes[kept] as number;
    const room = TEXT_MAX_BYTES - used;
    let part: string | null = null;
    if (first.block !== null && first.lines > 1) {
      const open = `${first.fence}${languageOf(first.path)}\n`;
      const close = `${first.fence}\n\n`;
      const note = (k: number): string => `[${first.lines - k} of this file's ${first.lines} lines not shown.]\n`;
      const fixed = byteLen(first.heading) + byteLen(open) + byteLen(close);
      const linesArr = first.text.split('\n');
      let best = 0;
      let shown = 0;
      let rawShown = 0;
      const raw = new Uint8Array(readFileSync(join(gameDir, first.path)));
      for (let k = 1; k < first.lines; k++) {
        shown += byteLen(linesArr[k - 1] as string) + 1;
        rawShown = raw.indexOf(0x0a, rawShown) + 1;
        if (fixed + shown + byteLen(note(k)) + byteLen(cutLine(restCount, after + (raw.length - rawShown))) <= room) best = k;
      }
      if (best > 0) {
        let rawEnd = 0;
        for (let k = 0; k < best; k++) rawEnd = raw.indexOf(0x0a, rawEnd) + 1;
        const head = linesArr.slice(0, best).map((l) => `${l}\n`).join('');
        part = `${first.heading}${open}${head}${close}${note(best)}${cutLine(restCount, after + (raw.length - rawEnd))}`;
      }
    }
    text += part ?? cutLine(restCount + 1, after + first.bytes);
  }

  // Screenshots: PNG/JPEG files in name order, first is the cover.
  const shotsDir = join(dir, 'screenshots');
  const shotNames = readdirSync(shotsDir, { withFileTypes: true })
    .filter((e) => e.isFile() && !e.name.startsWith('.'))
    .map((e) => e.name)
    .sort(byCodeUnit);
  if (shotNames.length === 0) throw new Error('screenshots/ holds no image');
  if (shotNames.length > SCREENSHOT_MAX) throw new Error(`screenshots/ holds ${shotNames.length} files, over ${SCREENSHOT_MAX}`);
  const images = shotNames.map((name) => {
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) throw new Error(`screenshots/${name}: bad image name`);
    const bytes = readFileSync(join(shotsDir, name));
    if (bytes.length > SCREENSHOT_MAX_BYTES) throw new Error(`screenshots/${name} is ${bytes.length} bytes, over ${SCREENSHOT_MAX_BYTES}`);
    const isPng = bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b);
    const isJpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if (!isPng && !isJpeg) throw new Error(`screenshots/${name} is neither PNG nor JPEG`);
    return {
      name,
      media_type: isPng ? 'image/png' : 'image/jpeg',
      sha256: createHash('sha256').update(bytes).digest('hex'),
      base64: bytes.toString('base64'),
    };
  });

  const doc = { schema: 'makefun/dossier/v1', cover: 0, text: text.replace(/\n+$/, '\n'), images };
  return canonicalJson(doc);
}

// ---------------------------------------------------------------- main
async function main(): Promise<void> {
  await selfCheck();
  mkdirSync(out, { recursive: true });
  cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  if (existsSync(join(here, 'screenshots'))) {
    cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
  }
  const dossier = buildDossier(out);
  writeFileSync(join(out, 'dossier.json'), dossier);
  log(`wrote game/, screenshots/ and dossier.json (${dossier.length} bytes) to ${out}`);
}

main().catch((err: unknown) => {
  // Hand-in must never crash the grader: report and exit 0 regardless.
  warn('hand-in problem:', err instanceof Error ? err.message : String(err));
});

// The shared totals of /hoehoehoes: how many boinks, jiggles and hoes everybody has made together.
// Everything else on the site is a plain file. Cloudflare runs this script only for the address below and for
// addresses that have no file, which are handed straight back for the usual 404.
//
//   GET  /hoehoehoes/api/totals  gives {"boinks":12,"jiggles":340,"hoes":5}
//   POST /hoehoehoes/api/totals  adds {"page":123,"boinks":[0,3],"jiggles":[20,41],"hoes":[0,0]}, gives the same
//
// page is a random number that a page picks when it is opened. The pairs say how many of that page's own have been
// counted already and how many are new. So a batch that was lost can be sent again, and one that arrives twice, late
// or out of order is still counted once.
//
// Nothing about a visitor is kept: no cookies, no addresses, no logs. The table of pages holds the random numbers with
// their counts and the day, and drops them after a day or two. Addresses only serve to hold back floods and never leave
// memory.
import { DurableObject } from 'cloudflare:workers';

const PATH = '/hoehoehoes/api/totals';
const KINDS = ['boinks', 'jiggles', 'hoes'];
const MAX_BODY = 200; // bytes
const MAX_COUNTED = 1e7; // of one page, of one kind
const MAX_NEW = 200; // of one kind in one batch: he can jiggle about that often in a minute
const MAX_NEW_A_MINUTE = 2000, MAX_BATCHES_A_MINUTE = 200; // from one address, which many people may share
const MINUTE = 60e3, DAY = 864e5;

export class Totals extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.minute = 0;
    this.senders = new Map();
    const { sql } = ctx.storage;
    sql.exec(`
      CREATE TABLE IF NOT EXISTS totals (id INTEGER PRIMARY KEY, boinks INTEGER, jiggles INTEGER, hoes INTEGER, day INTEGER);
      CREATE TABLE IF NOT EXISTS pages (page INTEGER PRIMARY KEY, boinks INTEGER, jiggles INTEGER, hoes INTEGER, day INTEGER);
      INSERT OR IGNORE INTO totals VALUES (1, 0, 0, 0, 0);
    `);
    this.totals = sql.exec('SELECT boinks, jiggles, hoes, day FROM totals').one();
  }

  read() {
    const { boinks, jiggles, hoes } = this.totals;
    return { boinks, jiggles, hoes };
  }

  // Gives the new totals, or null when this address has sent too much this minute.
  add(address, { page, ...batch }) {
    if (this.flooded(address, batch)) return null;
    const { storage } = this.ctx, { sql } = storage;
    const day = Math.floor(Date.now() / DAY);
    const seen = sql.exec('SELECT boinks, jiggles, hoes FROM pages WHERE page = ?', page).toArray()[0];
    const upTo = {}, totals = { ...this.totals, day };
    let gained = 0;
    for (const kind of KINDS) {
      const [counted, more] = batch[kind];
      const known = Math.max(seen?.[kind] ?? 0, counted);
      upTo[kind] = Math.max(known, counted + more);
      totals[kind] += upTo[kind] - known;
      gained += upTo[kind] - known;
    }
    if (!gained) return this.read();
    storage.transactionSync(() => {
      if (day !== this.totals.day) sql.exec('DELETE FROM pages WHERE day < ?', day - 1);
      sql.exec('INSERT OR REPLACE INTO pages VALUES (?, ?, ?, ?, ?)', page, upTo.boinks, upTo.jiggles, upTo.hoes, day);
      sql.exec('UPDATE totals SET boinks = ?, jiggles = ?, hoes = ?, day = ?', totals.boinks, totals.jiggles, totals.hoes, day);
    });
    this.totals = totals;
    return this.read();
  }

  flooded(address, batch) {
    const minute = Math.floor(Date.now() / MINUTE);
    if (minute !== this.minute) this.senders.clear();
    this.minute = minute;
    const sent = this.senders.get(address) ?? { batches: 0, boinks: 0, jiggles: 0, hoes: 0 };
    this.senders.set(address, sent);
    if (++sent.batches > MAX_BATCHES_A_MINUTE) return true;
    if (KINDS.some((kind) => sent[kind] + batch[kind][1] > MAX_NEW_A_MINUTE)) return true;
    for (const kind of KINDS) sent[kind] += batch[kind][1];
    return false;
  }
}

const isCount = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;

// Reads a batch, or gives null if it is anything but the small plain numbers described above.
function readBatch(text) {
  let sent;
  try { sent = JSON.parse(text); } catch { return null; }
  if (!isCount(sent?.page, Number.MAX_SAFE_INTEGER)) return null;
  const batch = { page: sent.page };
  for (const kind of KINDS) {
    const pair = sent[kind];
    if (!Array.isArray(pair) || pair.length !== 2 || !isCount(pair[0], MAX_COUNTED) || !isCount(pair[1], MAX_NEW)) return null;
    batch[kind] = pair;
  }
  return batch;
}

// Who sent it, for the limits. One household has a whole /64 of IPv6 addresses, so only that half counts.
function senderOf(request) {
  const address = request.headers.get('CF-Connecting-IP') ?? '';
  return address.includes(':') ? address.split('::')[0].split(':').slice(0, 4).join(':') : address;
}

const refuse = (status, why, headers) => new Response(why, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
const give = (totals) => Response.json(totals, { headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

export default {
  async fetch(request, env, ctx) {
    const { pathname, origin } = new URL(request.url);
    if (pathname !== PATH) return env.ASSETS.fetch(request);
    const everybody = ctx.exports.Totals.getByName('everybody');
    if (request.method === 'GET' || request.method === 'HEAD') return give(await everybody.read());
    if (request.method !== 'POST') return refuse(405, 'GET or POST only', { Allow: 'GET, HEAD, POST' });
    if (request.headers.get('Origin') !== origin) return refuse(403, 'Only from this site');
    // A length is always there when a browser sends a short text.
    if (!isCount(Number(request.headers.get('Content-Length') ?? NaN), MAX_BODY)) return refuse(413, 'Too long');
    const batch = readBatch(await request.text());
    if (!batch) return refuse(400, 'Not a batch of counts');
    const totals = await everybody.add(senderOf(request), batch);
    return totals ? give(totals) : refuse(429, 'Too many, wait a minute', { 'Retry-After': '60' });
  },
};

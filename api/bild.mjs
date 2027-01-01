// Holt ein Bild von einem fremden Link, wenn der Browser es wegen CORS nicht selbst auswerten darf.
// Ohne Anmeldung erreichbar, deshalb: nur https, nur öffentliche Adressen (auch nach Weiterleitungen), nur echte Bilder, höchstens 4 MB.
import https from 'node:https';
import dns from 'node:dns';
import { BlockList, isIP } from 'node:net';

const MAX = 4e6; // Vercel erlaubt rund 4,5 MB Antwort
const v4 = new BlockList(), v6 = new BlockList(), global6 = new BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]]) v4.addSubnet(a, n);
global6.addSubnet('2000::', 3, 'ipv6'); // alles andere (::1, fc00::, fe80::, ::ffff:…) ist nicht öffentlich
for (const [a, n] of [['2001::', 32], ['2001:db8::', 32], ['2002::', 16]]) v6.addSubnet(a, n, 'ipv6');
export const isPublic = ip => isIP(ip) === 4 ? !v4.check(ip) : isIP(ip) === 6 && global6.check(ip, 'ipv6') && !v6.check(ip, 'ipv6');

// Prüft bei jedem Verbindungsaufbau die Adresse, mit der wirklich verbunden wird
function lookup(host, opts, done) {
  dns.lookup(host, { all: true, family: opts.family || 0 }, (err, list) => {
    if (err) return done(err);
    if (!list.length || !list.every(x => isPublic(x.address))) return done(new Error('intern'));
    opts.all ? done(null, list) : done(null, list[0].address, list[0].family);
  });
}

const TYPES = [['image/jpeg', /^\xff\xd8\xff/], ['image/png', /^\x89PNG\r\n\x1a\n/], ['image/gif', /^GIF8[79]a/], ['image/webp', /^RIFF[\s\S]{4}WEBP/], ['image/avif', /^[\s\S]{4}ftypavi[fs]/]];
export const sniff = buf => TYPES.find(t => t[1].test(buf.subarray(0, 16).toString('latin1')))?.[0];

function get(url, signal) {
  const u = new URL(url), host = u.hostname.replace(/^\[|\]$/g, '');
  if (u.protocol !== 'https:' || u.port || u.username || u.password) throw new Error('adresse');
  if (isIP(host) && !isPublic(host)) throw new Error('intern'); // bei IP-Adressen läuft lookup nicht
  return new Promise((ok, fail) => https.get(u, { lookup, signal, agent: false, headers: { 'User-Agent': 'Geigenstoecke/1.0', Accept: 'image/*', 'Accept-Encoding': 'identity' } }, ok).on('error', fail));
}

export async function load(url) {
  const signal = AbortSignal.timeout(10000);
  for (let hop = 0; hop <= 3; hop++) {
    const r = await get(url, signal);
    try {
      if ([301, 302, 303, 307, 308].includes(r.statusCode) && r.headers.location) { url = new URL(r.headers.location, url).href; continue }
      if (r.statusCode !== 200) throw new Error('status ' + r.statusCode);
      if (+r.headers['content-length'] > MAX) throw new Error('groß');
      const parts = [];
      let size = 0;
      for await (const p of r) { if ((size += p.length) > MAX) throw new Error('groß'); parts.push(p) }
      const body = Buffer.concat(parts), type = sniff(body);
      if (!type) throw new Error('kein bild');
      return { body, type };
    } finally { r.destroy() }
  }
  throw new Error('weiterleitungen');
}

export async function GET(request) {
  const no = (status, error) => Response.json({ error }, { status });
  if (request.headers.get('sec-fetch-site') === 'cross-site') return no(403, 'fremde seite'); // kein Gratis-Proxy für andere Websites
  try {
    const { body, type } = await load(new URL(request.url, 'https://x').searchParams.get('u'));
    return new Response(body, { headers: { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'", 'Cache-Control': 'public, max-age=86400, s-maxage=86400' } });
  } catch (e) {
    return no(400, e.message);
  }
}

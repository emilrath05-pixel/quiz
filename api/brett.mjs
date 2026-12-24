// Fragen zu einem Thema von der KI holen. Läuft über Vercels AI Gateway, die Anmeldung dafür kommt von Vercel selbst, hier liegt kein Schlüssel.
const DB = 'https://pdicemntgvmhlkxjwlvw.supabase.co/rest/v1/rpc/', DBKEY = 'sb_publishable_mH3rU4M1w9Q_C1cA00qWVg_PWNdjiAF';
const MODELS = ['anthropic/claude-sonnet-5.6', 'anthropic/claude-haiku-5.5', 'openai/gpt-6-luna']; // der Reihe nach, falls eins nicht frei ist
const N = 5, str = { type: 'string' }, obj = p => ({ type: 'object', properties: p, required: Object.keys(p), additionalProperties: false });
const SCHEMA = obj({ title: str, cats: { type: 'array', items: obj({ name: str, q: { type: 'array', items: obj({ q: str, a: str }) } }) } });
const RULES = `Du schreibst Fragen für einen Quizabend unter Freunden, gespielt wie Jeopardy, auf Deutsch.
Du bekommst ein Thema. Mach daraus genau ${N} abwechslungsreiche Kategorien, die alle zum Thema gehören, mit je genau ${N} Fragen.
In jeder Kategorie steigt die Schwierigkeit: Frage 1 weiß fast jeder, Frage 3 wissen Interessierte, Frage 5 ist für echte Kenner.
Jede Frage hat genau eine eindeutige, kurze Antwort, die man laut sagen kann. Nimm nur Fakten, bei denen du dir sicher bist und die sich nicht ständig ändern.
Die Antwort darf nicht in der Frage oder im Kategorienamen stecken. Keine Frage doppelt. Kategorienamen höchstens 20 Zeichen, title ist ein kurzer Name für das Brett.`;

const text = (v, max) => typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;
export function check(d) {
  const cats = d?.cats?.slice(0, N).map(c => ({ name: text(c.name, 40), q: c.q?.slice(0, N).map(x => ({ q: text(x.q, 400), a: text(x.a, 200) })) }));
  return cats?.length === N && cats.every(c => c.name && c.q?.length === N && c.q.every(x => x.q && x.a)) ? { title: text(d.title, 60), cats } : null;
}

export async function POST(request) {
  const no = (status, error) => Response.json({ error }, { status });
  const b = await request.json().catch(() => null), topic = text(b?.topic, 100);
  if (!topic || typeof b.k !== 'string') return no(400, 'Bitte gib ein Thema ein.');
  const r = await fetch(DB + 'quiz_ai', { method: 'POST', headers: { apikey: DBKEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ k: b.k }) }).catch(() => null);
  if (!r?.ok) return no(503, 'Der Online-Speicher ist gerade nicht erreichbar.');
  const ok = await r.json();
  if (ok === null) return no(401, 'Bitte melde dich neu an.');
  if (!ok) return no(429, 'Für heute sind genug Bretter erstellt. Morgen geht es weiter.');
  const why = []; // Gründe der KI-Anbieter, sieht nur wer angemeldet ist
  for (const model of MODELS) try {
    const g = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(80000),
      headers: { Authorization: 'Bearer ' + request.headers.get('x-vercel-oidc-token'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: 8000, messages: [{ role: 'system', content: RULES }, { role: 'user', content: 'Thema: ' + topic }], response_format: { type: 'json_schema', json_schema: { name: 'brett', strict: true, schema: SCHEMA } } }),
    });
    if (!g.ok) { why.push(`${model} ${g.status} ${(await g.text()).slice(0, 300)}`); continue }
    const board = check(JSON.parse((await g.json()).choices[0].message.content));
    if (board) return Response.json({ ...board, model });
    why.push(model + ' unvollständig');
  } catch (e) { why.push(`${model} ${e}`) }
  console.error(why);
  return Response.json({ error: 'Die KI antwortet gerade nicht. Bitte versuch es gleich nochmal.', why }, { status: 502 });
}

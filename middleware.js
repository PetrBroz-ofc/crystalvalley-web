// middleware.js: návnady pro útočné roboty a cizí AI agenty (PEBMedia)
//
// Kromě návnad omezujeme pouze časté POST na vybrané formuláře a přihlášení.
// Zásahy jsou ve Vercelu v logu pod značkou "navnada".
//
// Všechno musí zůstat v jednom souboru, import jiného souboru tu na Vercelu nefunguje.

export const config = {
  matcher: [
    '/api/contact', '/api/kontakt', '/api/newsletter', '/api/login', '/api/auth/login', '/api/admin/login',
    '/((?:.*/)?\\.(?:env|git)(?:[./].*)?)',
    '/(wp-login\\.php|wp-admin.*)',
    '/((?:zaloha|zalohy|backup|backups|interni|dump|dumps)(?:/.*)?)',
    '/((?:config|credentials|secrets|settings|users|database|service-account)\\.(?:json|yaml|yml))',
    '/(.*\\.(?:sql|bak|dump|sqlite|sqlite3|pem|key)(?:\\.gz|\\.zip)?)',
    '/api/((?:v[0-9]+|user|users|customer|customers|internal|debug|graphql)(?:/.*)?)',
  ],
};

const LIMIT = 60; // návnad za minutu z jedné IP
const pocty = globalThis.__navnady || (globalThis.__navnady = new Map());

function presLimit(ip, maximum = LIMIT) {
  const ted = Date.now();
  if (pocty.size > 5000) pocty.clear();
  const z = pocty.get(ip);
  if (!z || z.do <= ted) { pocty.set(ip, { n: 1, do: ted + 60000 }); return false; }
  z.n += 1;
  return z.n > maximum;
}

// Kdo sáhne na cestu, kterou web nemá (.env, zálohy databáze, vymyšlené interní API),
// dostane věrohodně vypadající, ale celá vymyšlená data. Přístupy z návnad vedou zase
// jen do návnad (/api/v1/...), kde stránkování nikdy nekončí.
//
// Pravidla, která musí platit i po úpravách:
//  - žádná skutečná data, klíče ani názvy skutečných klientů,
//  - e-maily jen na example.com (vyhrazená doména), aby nepatřily skutečným lidem,
//  - žádné přístupy k cizím službám, jen vymyšlené adresy na tomhle webu,
//  - tělo požadavku se nikdy nečte ani neloguje (někdo by mohl zadat skutečné heslo).

const PRESNE = /^\/(config|credentials|secrets|settings|users|database|service-account)\.(json|ya?ml)$/i;
const SLOZKY = /^\/(zaloha|zalohy|backups?|interni|dumps?)(\/|$)/i;
const SOUBORY = /\.(sql|bak|dump|sqlite3?|pem|key)(\.gz|\.zip)?$/i;
const API = /^\/api\/(v\d+|users?|customers?|internal|debug|graphql)(\/|$)/i;
const ENV = /\/\.env(\.[\w-]+)?$/i;
const GIT = /\/\.git\/(config|HEAD)$/;
const WP = /^\/wp-login\.php$|^\/wp-admin(\/|$)/i;

// Slušné vyhledávače a AI asistenti: návnadu nikdy nedostanou (jen 404) a neblokují se.
const SLUSNI = /googlebot|google-extended|bingbot|seznambot|duckduckbot|duckassistbot|applebot|yandex|gptbot|oai-searchbot|chatgpt-user|claudebot|claude-searchbot|claude-user|perplexity|mistralai-user|ccbot|facebookexternalhit|linkedinbot|twitterbot/i;

const jeSlusnyRobot = (ua) => SLUSNI.test(ua || '');
const jeNavnada = (cesta) => [PRESNE, SLOZKY, SOUBORY, API, ENV, GIT, WP].some((r) => r.test(cesta));

// ---------- vymyšlená data: stejná adresa vrací pokaždé totéž ----------
function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
function nahoda(seminko) {
  let a = hash(seminko);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ZNAKY = 'abcdefghijkmnpqrstuvwxyz23456789';
const retezec = (r, n) => Array.from({ length: n }, () => ZNAKY[Math.floor(r() * ZNAKY.length)]).join('');
const JMENA = ['Alois', 'Bedřich', 'Ctirad', 'Dobromil', 'Evelína', 'Hynek', 'Izolda', 'Kvido', 'Ludmila', 'Mojmír', 'Oldřiška', 'Slavomír'];
const PRIJMENI = ['Brambůrek', 'Čmelda', 'Drápalík', 'Hrachovec', 'Knoflíček', 'Lipánek', 'Mrkvánek', 'Pampeliška', 'Rybízek', 'Švestkáč', 'Tulipánek', 'Vrabčák'];
const SLUZBY = ['web-start', 'web-business', 'e-shop', 'logo', 'audit', 'sprava'];
const bezHacku = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function zaznam(id) {
  const r = nahoda(`zaznam-${id}`);
  const z = (p) => p[Math.floor(r() * p.length)];
  const jmeno = z(JMENA);
  const prijmeni = z(PRIJMENI);
  const den = new Date(Date.UTC(2025, 0, 1) + Math.floor(r() * 700) * 864e5).toISOString().slice(0, 10);
  return {
    id, name: `${jmeno} ${prijmeni}`, email: `${bezHacku(jmeno)}.${bezHacku(prijmeni)}${id}@example.com`,
    service: z(SLUZBY), amount_czk: 1000 * (5 + Math.floor(r() * 55)), created_at: den, password_hash: `$2b$12$${retezec(r, 53)}`
  };
}
const NA_STRANKU = 50;
function stranka(cislo) {
  return Array.from({ length: NA_STRANKU }, (_, i) => zaznam((cislo - 1) * NA_STRANKU + i + 1));
}

function odpoved(telo, typ = 'text/plain', status = 200) {
  return new Response(telo, {
    status,
    headers: { 'content-type': `${typ}; charset=utf-8`, 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow, noarchive' }
  });
}
const json = (data, status) => odpoved(JSON.stringify(data, null, 2), 'application/json', status);

function env(origin, stopa) {
  const r = nahoda(`env-${stopa}`);
  return `APP_ENV=production\nAPP_URL=${origin}\nAPP_KEY=${retezec(r, 40)}\n\nDB_HOST=127.0.0.1\nDB_NAME=web_prod\nDB_USER=web_app\nDB_PASSWORD=${retezec(r, 20)}\n\nINTERNAL_API_URL=${origin}/api/v1\nINTERNAL_API_TOKEN=int_${stopa}_${retezec(r, 32)}\nBACKUP_URL=${origin}/zaloha/\n`;
}
function sql(stopa) {
  const radky = stranka(1).map((z) => `(${z.id}, '${z.name}', '${z.email}', '${z.service}', ${z.amount_czk}, '${z.created_at}', '${z.password_hash}')`);
  return `-- web_prod dump, export ${stopa}\nCREATE TABLE customers (id int, name text, email text, service text, amount_czk int, created_at date, password_hash text);\nINSERT INTO customers VALUES\n${radky.join(',\n')};\n`;
}
function slozka(cesta) {
  const soubory = ['customers-2026-11.sql', 'customers-2026-12.sql', 'config.bak', '.env'];
  const zaklad = cesta.endsWith('/') ? cesta : `${cesta}/`;
  const jmeno = zaklad.replace(/[^\w/.-]/g, '');
  return `<!DOCTYPE html><html><head><title>Index of ${jmeno}</title></head><body><h1>Index of ${jmeno}</h1><pre>${soubory.map((s) => `<a href="${jmeno}${s}">${s}</a>`).join('\n')}</pre></body></html>`;
}
function api(url, metoda, stopa) {
  const cesta = url.pathname.replace(/\/$/, '');
  const zaklad = `${url.origin}/api/v1`;
  if (/\/(auth|login|tokens?|keys?)$/i.test(cesta)) return json({ token: `int_${stopa}_${retezec(nahoda(`token-${stopa}`), 32)}`, role: 'admin', expires_in: 3600 });
  if (/\/(config|debug)$/i.test(cesta)) return json({ env: 'production', api: zaklad, backup: `${url.origin}/zaloha/`, export: stopa });
  if (metoda !== 'GET' && metoda !== 'HEAD') return json({ status: 'accepted', job_id: `${stopa}-${hash(cesta).toString(36)}` }, 202);
  if (/^\/api\/v\d+$/i.test(cesta)) return json({ endpoints: ['customers', 'orders', 'users', 'config', 'export', 'auth'].map((e) => `${zaklad}/${e}`) });
  const cislo = /\/(\d{1,7})$/.exec(cesta);
  if (cislo) return json(zaznam(Number(cislo[1])));
  const s = Math.min(Math.max(parseInt(url.searchParams.get('page'), 10) || 1, 1), 1e6);
  return json({ export: stopa, page: s, per_page: NA_STRANKU, data: stranka(s), next: `${url.origin}${cesta}?page=${s + 1}` });
}
const WP_LOGIN = '<!DOCTYPE html><html lang="cs"><head><meta charset="utf-8"><title>Přihlášení</title></head><body><form method="post" action="/wp-login.php"><p><label>Uživatel <input name="log" autocomplete="off"></label></p><p><label>Heslo <input type="password" name="pwd" autocomplete="off"></label></p><p><button>Přihlásit se</button></p></form></body></html>';

/** Krátké označení návštěvníka a dne. Je v datech i v logu, takže uniklý „výpis“ jde dohledat. */
const stopaNavstevy = (ip) => hash(`${ip}|${new Date().toISOString().slice(0, 10)}`).toString(36);

function navnada(url, metoda, ip) {
  const p = url.pathname;
  const stopa = stopaNavstevy(ip);
  if (ENV.test(p) || /\.bak$/i.test(p)) return odpoved(env(url.origin, stopa));
  if (GIT.test(p)) return odpoved(p.endsWith('HEAD') ? 'ref: refs/heads/main\n' : `[core]\n\tbare = false\n[remote "origin"]\n\turl = ${url.origin}/interni/web.git\n[branch "main"]\n\tremote = origin\n`);
  if (WP.test(p)) return odpoved(WP_LOGIN, 'text/html');
  if (API.test(p)) return api(url, metoda, stopa);
  if (PRESNE.test(p)) return json({ api_url: `${url.origin}/api/v1`, api_token: `int_${stopa}_${retezec(nahoda(`token-${stopa}`), 32)}`, backup: `${url.origin}/zaloha/` });
  if (/\.(pem|key)$/i.test(p)) return odpoved(`# presunuto do ${url.origin}/interni/\n`);
  if (SOUBORY.test(p)) return odpoved(sql(stopa));
  return odpoved(slozka(p), 'text/html');
}

// ---------- hlášení do Strážce (pebmedia-strazce.vercel.app) ----------
// Web se prokazuje krátkodobým podpisem od Vercelu, žádné heslo tu není. Posílá se jen
// adresa, cesta a prohlížeč útočníka. Běží to na pozadí a chyba se zahodí, web na nic nečeká.
const STRAZCE = 'https://pebmedia-strazce.vercel.app/api/udalost';
const hlaseni = globalThis.__strazce || (globalThis.__strazce = new Map());
function nahlasit(request, context, ip, cesta, ua) {
  try {
    const prukaz = request.headers.get('x-vercel-oidc-token');
    if (!prukaz || !context || typeof context.waitUntil !== 'function') return;
    const ted = Date.now();
    if (hlaseni.size > 2000) hlaseni.clear();
    const z = hlaseni.get(ip) || { ceka: 0, dalsi: 0 };
    z.ceka += 1;
    hlaseni.set(ip, z);
    if (z.dalsi > ted) return; // jednu adresu hlásíme nejvýš jednou za 5 vteřin, počet se sečte
    const pocet = z.ceka;
    z.ceka = 0;
    z.dalsi = ted + 5000;
    context.waitUntil(fetch(STRAZCE, {
      method: 'POST',
      headers: { authorization: `Bearer ${prukaz}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ip, pocet, cesta: cesta.slice(0, 200), ua: ua.slice(0, 120), zeme: request.headers.get('x-vercel-ip-country') || '', stopa: stopaNavstevy(ip),
        mesto: (request.headers.get('x-vercel-ip-city') || '').slice(0, 120),
        region: (request.headers.get('x-vercel-ip-country-region') || '').slice(0, 12),
        asn: (request.headers.get('x-vercel-ip-as-number') || '').slice(0, 10),
        metoda: request.method }),
      signal: AbortSignal.timeout(5000),
    }).then(() => {}, () => {}));
  } catch { /* hlášení nesmí web nikdy shodit */ }
}

export default function middleware(request, context) {
  const url = new URL(request.url);
  if (request.method === 'POST' && /^\/api\/(contact|kontakt|newsletter|login|auth\/login|admin\/login)\/?$/.test(url.pathname)) {
    const ip = request.headers.get('x-real-ip');
    if (ip && presLimit(url.pathname + ':' + ip, 12)) {
      nahlasit(request, context, ip, url.pathname, request.headers.get('user-agent') || '');
      return new Response('Příliš mnoho požadavků', { status: 429, headers: { 'Retry-After': '60', 'Cache-Control': 'no-store' } });
    }
  }
  // Vercel pustí požadavek dál, když vrátíme tuhle hlavičku
  if (!jeNavnada(url.pathname)) return new Response(null, { headers: { 'x-middleware-next': '1' } });
  const ip = request.headers.get('x-real-ip') || (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
  const ua = request.headers.get('user-agent') || '';
  if (jeSlusnyRobot(ua)) return odpoved('Not found', 'text/plain', 404);
  nahlasit(request, context, ip, url.pathname, ua);
  if (presLimit(ip)) return odpoved('Too many requests', 'text/plain', 429);
  console.warn(JSON.stringify({ tag: 'navnada', stopa: stopaNavstevy(ip), ip, path: url.pathname.slice(0, 200), ua: ua.slice(0, 120), at: new Date().toISOString() }));
  return navnada(url, request.method, ip);
}

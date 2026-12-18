import { getShortLang, t } from '../core/i18n.js';
import { sanitizeHttpUrl } from './url-utils.js';

const MAX_FUZZY_LEN = 48;
const IGNORED_SUBDOMAINS = new Set(['www', 'es', 'en', 'm', 'mobile', 'web', 'open']);
const DP_SCRATCH = new Int16Array((MAX_FUZZY_LEN + 1) * (MAX_FUZZY_LEN + 1));

function getPopularSites(lang = getShortLang()) {
  const wikiHost = lang === 'en' ? 'en.wikipedia.org' : 'es.wikipedia.org';
  const mdnPath = lang === 'en' ? 'en-US' : 'es';

  return [
    { title: 'Google', url: 'https://www.google.com', aliases: ['buscador', 'search', 'gugle'] },
    { title: 'Gmail', url: 'https://mail.google.com', aliases: ['correo', 'mail', 'email'] },
    { title: 'Google Drive', url: 'https://drive.google.com', aliases: ['drive', 'gdrive', 'nube'] },
    { title: 'Google Docs', url: 'https://docs.google.com', aliases: ['documentos', 'docs', 'word'] },
    { title: 'Google Sheets', url: 'https://sheets.google.com', aliases: ['hojas', 'sheets', 'excel'] },
    { title: 'Google Calendar', url: 'https://calendar.google.com', aliases: ['calendario', 'agenda', 'gcal'] },
    { title: 'Google Maps', url: 'https://maps.google.com', aliases: ['mapas', 'maps'] },
    { title: 'Google Translate', url: 'https://translate.google.com', aliases: ['traductor', 'translate', 'traducir'] },
    { title: 'Google Meet', url: 'https://meet.google.com', aliases: ['meet', 'reunion', 'videollamada'] },
    { title: 'Google Photos', url: 'https://photos.google.com', aliases: ['fotos', 'photos'] },
    { title: 'YouTube', url: 'https://www.youtube.com', aliases: ['yt', 'videos', 'yutub'] },
    { title: 'YouTube Music', url: 'https://music.youtube.com', aliases: ['ytmusic', 'musica'] },
    { title: 'GitHub', url: 'https://github.com', aliases: ['gh', 'git', 'repos'] },
    { title: 'GitLab', url: 'https://gitlab.com', aliases: ['gitlab'] },
    { title: 'StackOverflow', url: 'https://stackoverflow.com', aliases: ['so', 'stack overflow'] },
    { title: 'MDN Web Docs', url: `https://developer.mozilla.org/${mdnPath}/`, aliases: ['mdn', 'mozilla'] },
    { title: 'Wikipedia', url: `https://${wikiHost}`, aliases: ['wiki', 'enciclopedia'] },
    { title: 'ChatGPT', url: 'https://chatgpt.com', aliases: ['openai', 'gpt', 'ia', 'ai'] },
    { title: 'Claude', url: 'https://claude.ai', aliases: ['anthropic', 'ia', 'ai'] },
    { title: 'Gemini', url: 'https://gemini.google.com', aliases: ['bard', 'ia', 'ai'] },
    { title: 'Perplexity', url: 'https://www.perplexity.ai', aliases: ['perplexity', 'ia', 'ai'] },
    { title: 'WhatsApp Web', url: 'https://web.whatsapp.com', aliases: ['whatsapp', 'wsp', 'wasap', 'watsap'] },
    { title: 'Telegram Web', url: 'https://web.telegram.org', aliases: ['telegram', 'tg'] },
    { title: 'Discord', url: 'https://discord.com/app', aliases: ['discord', 'dc'] },
    { title: 'Reddit', url: 'https://www.reddit.com', aliases: ['reddit'] },
    { title: 'X (Twitter)', url: 'https://x.com', aliases: ['twitter', 'tuiter', 'x'] },
    { title: 'Instagram', url: 'https://www.instagram.com', aliases: ['ig', 'insta'] },
    { title: 'Facebook', url: 'https://www.facebook.com', aliases: ['fb', 'feisbuk', 'face'] },
    { title: 'LinkedIn', url: 'https://www.linkedin.com', aliases: ['linkedin', 'empleo'] },
    { title: 'TikTok', url: 'https://www.tiktok.com', aliases: ['tiktok'] },
    { title: 'Pinterest', url: 'https://www.pinterest.com', aliases: ['pinterest'] },
    { title: 'Twitch', url: 'https://www.twitch.tv', aliases: ['twitch', 'streams'] },
    { title: 'Spotify', url: 'https://open.spotify.com', aliases: ['spotify', 'musica'] },
    { title: 'Netflix', url: 'https://www.netflix.com', aliases: ['netflix', 'peliculas', 'series'] },
    { title: 'Prime Video', url: 'https://www.primevideo.com', aliases: ['prime', 'amazon prime'] },
    { title: 'Disney+', url: 'https://www.disneyplus.com', aliases: ['disney', 'disneyplus'] },
    { title: 'Crunchyroll', url: 'https://www.crunchyroll.com', aliases: ['crunchyroll', 'anime'] },
    { title: 'Notion', url: 'https://www.notion.so', aliases: ['notion', 'notas'] },
    { title: 'Figma', url: 'https://www.figma.com', aliases: ['figma', 'diseno'] },
    { title: 'Canva', url: 'https://www.canva.com', aliases: ['canva', 'diseno'] },
    { title: 'Excalidraw', url: 'https://excalidraw.com', aliases: ['excalidraw', 'diagrama'] },
    { title: 'Trello', url: 'https://trello.com', aliases: ['trello', 'kanban'] },
    { title: 'Outlook', url: 'https://outlook.live.com', aliases: ['outlook', 'hotmail', 'correo'] },
    { title: 'Microsoft 365', url: 'https://www.microsoft365.com', aliases: ['office', 'microsoft'] },
    { title: 'DeepL', url: 'https://www.deepl.com/translator', aliases: ['deepl', 'traductor'] },
    { title: 'RAE', url: 'https://dle.rae.es', aliases: ['rae', 'diccionario'] },
    { title: 'npm', url: 'https://www.npmjs.com', aliases: ['npm', 'node'] },
    { title: 'PyPI', url: 'https://pypi.org', aliases: ['pypi', 'pip', 'python'] },
    { title: 'CodePen', url: 'https://codepen.io', aliases: ['codepen'] },
    { title: 'Vercel', url: 'https://vercel.com', aliases: ['vercel'] },
    { title: 'Cloudflare', url: 'https://dash.cloudflare.com', aliases: ['cloudflare'] },
    { title: 'Docker Hub', url: 'https://hub.docker.com', aliases: ['docker'] },
    { title: 'Amazon', url: 'https://www.amazon.com', aliases: ['amazon', 'tienda'] },
    { title: 'Mercado Libre', url: 'https://www.mercadolibre.com', aliases: ['mercadolibre', 'ml'] },
    { title: 'AliExpress', url: 'https://www.aliexpress.com', aliases: ['aliexpress'] },
    { title: 'eBay', url: 'https://www.ebay.com', aliases: ['ebay'] },
    { title: 'Duolingo', url: 'https://www.duolingo.com', aliases: ['duolingo', 'idiomas'] },
    { title: 'Coursera', url: 'https://www.coursera.org', aliases: ['coursera', 'cursos'] },
    { title: 'Udemy', url: 'https://www.udemy.com', aliases: ['udemy', 'cursos'] },
    { title: 'Internet Archive', url: 'https://archive.org', aliases: ['archive', 'wayback'] }
  ];
}

export function normalizeSearchText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function stripUrlDecorators(str) {
  return normalizeSearchText(str)
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '');
}

function buildEntry(raw, source, priorityBonus) {
  const safeUrl = sanitizeHttpUrl(raw && raw.url);
  if (!safeUrl) return null;

  let parsed;
  try {
    parsed = new URL(safeUrl);
  } catch (_) {
    return null;
  }

  const hostNorm = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const port = parsed.port ? `:${parsed.port}` : '';
  const rawPath = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
  const key = `${hostNorm}${port}${rawPath.toLowerCase()}${parsed.search}`;
  if (!key) return null;

  const cleanTitle = typeof raw.title === 'string' ? raw.title.trim().slice(0, 64) : '';
  let title = cleanTitle;
  if (!title) {
    if (!hostNorm) {
      title = t('stoneDefaultSite');
    } else {
      const stem = hostNorm.split('.')[0] || hostNorm;
      title = stem.charAt(0).toUpperCase() + stem.slice(1);
    }
  }

  const normTitle = normalizeSearchText(title);
  const collapsedTitle = normTitle.replace(/[^a-z0-9]/g, '');
  const titleWords = normTitle.split(/[^a-z0-9]+/).filter(Boolean);

  const hostWithPort = parsed.host.toLowerCase().replace(/^www\./, '');
  const displayHostPort = parsed.host.replace(/^www\./i, '');
  const displayPath = parsed.pathname === '/' && !parsed.search && !parsed.hash ? '' : parsed.pathname;
  const displayUrl = `${displayHostPort}${displayPath}${parsed.search}${parsed.hash}`;
  const normDisplayUrl = normalizeSearchText(displayUrl);

  const hostLabels = hostNorm.split('.').filter(Boolean);
  const hostStems =
    hostLabels.length > 1
      ? hostLabels
          .slice(0, -1)
          .filter((lbl, idx) => {
            if (lbl.length < 2 || lbl === 'co' || lbl === 'com') return false;
            if (hostLabels.length >= 3 && idx === 0 && IGNORED_SUBDOMAINS.has(lbl)) return false;
            return true;
          })
      : hostLabels;
  const pathWords = parsed.pathname
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2);

  const aliases = Array.isArray(raw.aliases)
    ? raw.aliases.map((a) => normalizeSearchText(a)).filter(Boolean)
    : [];

  const fuzzyTargets = [];
  if (collapsedTitle) fuzzyTargets.push(collapsedTitle);
  for (let i = 0; i < hostStems.length; i++) {
    if (hostStems[i]) fuzzyTargets.push(hostStems[i]);
  }
  if (hostNorm) fuzzyTargets.push(hostNorm);
  for (let i = 0; i < titleWords.length; i++) {
    if (titleWords[i].length >= 3) fuzzyTargets.push(titleWords[i]);
  }
  for (let i = 0; i < aliases.length; i++) {
    if (aliases[i].length >= 4) fuzzyTargets.push(aliases[i]);
  }

  return {
    key,
    title,
    url: safeUrl,
    displayUrl,
    source,
    priorityBonus,
    normTitle,
    collapsedTitle,
    titleWords,
    hostNorm,
    hostWithPort,
    normDisplayUrl,
    hostStems,
    pathWords,
    aliases,
    fuzzyTargets,
    bangPrefix: raw.bangPrefix || ''
  };
}

function bangOriginUrl(bang) {
  if (!bang || !bang.url) return '';
  const sample = String(bang.url).replaceAll('{q}', 'test');
  const safe = sanitizeHttpUrl(sample);
  if (!safe) return '';
  try {
    return new URL(safe).origin + '/';
  } catch (_) {
    return '';
  }
}

export function buildSiteCatalog(options = {}) {
  const lang = options.lang || getShortLang();
  const byKey = new Map();

  const register = (raw, source, priorityBonus) => {
    const entry = buildEntry(raw, source, priorityBonus);
    if (!entry) return;
    const existing = byKey.get(entry.key);
    if (existing) {
      if (entry.aliases.length > 0) {
        const merged = new Set([...existing.aliases, ...entry.aliases]);
        existing.aliases = Array.from(merged);
        for (let i = 0; i < entry.aliases.length; i++) {
          const a = entry.aliases[i];
          if (a.length >= 4 && !existing.fuzzyTargets.includes(a)) {
            existing.fuzzyTargets.push(a);
          }
        }
      }
      if (!existing.bangPrefix && entry.bangPrefix) {
        existing.bangPrefix = entry.bangPrefix;
      }
      return;
    }
    byKey.set(entry.key, entry);
  };

  const stones = Array.isArray(options.stones) ? options.stones : [];
  stones.forEach((s) => register(s, 'stone', 45));

  const recentSites = Array.isArray(options.recentSites) ? options.recentSites : [];
  recentSites.forEach((r, idx) => {
    const visitsBoost = Math.min(4, (Number(r && r.visits) || 1) * 0.5);
    const recencyBoost = Math.max(0, 4 - idx * 0.25);
    register(r, 'recent', 32 + visitsBoost + recencyBoost);
  });

  const topSites = Array.isArray(options.topSites) ? options.topSites : [];
  topSites.forEach((ts, idx) => {
    const rankBoost = Math.max(0, 6 - idx * 0.35);
    register(ts, 'topSite', 22 + rankBoost);
  });

  const bangValues = options.bangMap ? Object.values(options.bangMap) : [];
  bangValues.forEach((b) => {
    const originUrl = bangOriginUrl(b);
    if (!originUrl) return;
    register(
      {
        title: b.label,
        url: originUrl,
        aliases: [b.prefix.slice(1)],
        bangPrefix: b.prefix
      },
      'bang',
      14
    );
  });

  getPopularSites(lang).forEach((p) => register(p, 'popular', 0));

  return Array.from(byKey.values());
}

/**
 * Restricted Damerau-Levenshtein distance returning both full-string distance
 * and best prefix distance (comparing `q` against any prefix of `target`).
 */
export function damerauPrefixDistance(q, target, maxDist) {
  const n = q.length;
  const fullTargetLen = target.length;
  if (n === 0 || fullTargetLen === 0) {
    return { fullDist: Math.max(n, fullTargetLen), prefixDist: n };
  }
  if (n > MAX_FUZZY_LEN || fullTargetLen > MAX_FUZZY_LEN) {
    return { fullDist: Infinity, prefixDist: Infinity };
  }

  const m = Math.min(fullTargetLen, n + maxDist);
  const cols = m + 1;
  const dp = DP_SCRATCH;

  for (let i = 0; i <= n; i++) dp[i * cols] = i;
  for (let j = 0; j <= m; j++) dp[j] = j;

  for (let i = 1; i <= n; i++) {
    const rowOff = i * cols;
    const prevOff = (i - 1) * cols;
    const prev2Off = (i - 2) * cols;
    const qi = q.charCodeAt(i - 1);

    for (let j = 1; j <= m; j++) {
      const tj = target.charCodeAt(j - 1);
      const cost = qi === tj ? 0 : 1;
      let val = dp[prevOff + j] + 1;
      const ins = dp[rowOff + j - 1] + 1;
      const sub = dp[prevOff + j - 1] + cost;
      if (ins < val) val = ins;
      if (sub < val) val = sub;

      if (
        i > 1 &&
        j > 1 &&
        qi === target.charCodeAt(j - 2) &&
        q.charCodeAt(i - 2) === tj
      ) {
        const trans = dp[prev2Off + j - 2] + 1;
        if (trans < val) val = trans;
      }
      dp[rowOff + j] = val;
    }
  }

  const lastRowOff = n * cols;
  const fullDist = m === fullTargetLen ? dp[lastRowOff + m] : Infinity;
  let prefixDist = Infinity;
  const jMin = Math.max(1, n - maxDist);
  for (let j = jMin; j <= m; j++) {
    const d = dp[lastRowOff + j];
    if (d < prefixDist) prefixDist = d;
  }

  return { fullDist, prefixDist };
}

export function subsequenceScore(q, target) {
  if (q.length < 3 || target.length < q.length) return 0;
  if (q[0] !== target[0]) return 0;

  let qi = 0;
  let lastMatch = -1;
  let maxGap = 0;
  for (let ti = 0; ti < target.length && qi < q.length; ti++) {
    if (target[ti] === q[qi]) {
      if (lastMatch >= 0) {
        const gap = ti - lastMatch - 1;
        if (gap > maxGap) maxGap = gap;
      }
      lastMatch = ti;
      qi++;
    }
  }

  if (qi < q.length) return 0;
  const span = lastMatch + 1;
  if (span > q.length * 2 || maxGap > 3) return 0;

  return 540 - (span - q.length) * 14 - maxGap * 12;
}

function fuzzyScoreToken(q, target) {
  if (!q || !target || q.length < 4 || q.length > MAX_FUZZY_LEN || target.length > MAX_FUZZY_LEN) {
    return 0;
  }

  const sameFirst = q[0] === target[0];
  const maxDist = q.length >= 6 ? 2 : sameFirst && target.length >= 5 ? 2 : 1;
  const { fullDist, prefixDist } = damerauPrefixDistance(q, target, maxDist);

  if (fullDist <= maxDist) {
    const allowedFull = q.length >= 6 ? 2 : q.length === 5 && sameFirst && target.length >= 5 ? 2 : 1;
    if (fullDist <= allowedFull) {
      return 620 - fullDist * 75 - Math.abs(target.length - q.length) * 6;
    }
  }

  const allowedPrefix = q.length >= 6 ? (sameFirst ? 2 : 1) : sameFirst ? 1 : 0;
  if (allowedPrefix > 0 && prefixDist <= allowedPrefix) {
    return 560 - prefixDist * 85 - Math.max(0, target.length - q.length) * 3;
  }

  return 0;
}

function buildPreparedQuery(rawQuery) {
  const qNorm = normalizeSearchText(rawQuery);
  if (!qNorm) return null;
  const qUrl = qNorm.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const qCollapsed = qUrl.replace(/[^a-z0-9]/g, '');
  const qWords = qNorm.split(/\s+/).filter(Boolean);
  const isSingleToken = qWords.length === 1;
  return {
    qNorm,
    qUrl,
    qCollapsed,
    qWords,
    isSingleToken,
    fuzzyQuery: isSingleToken ? qUrl : qCollapsed
  };
}

function scorePreparedCandidate(pq, entry) {
  const { qNorm, qUrl, qCollapsed, qWords, isSingleToken, fuzzyQuery } = pq;
  let best = 0;

  // 1. Exact matches
  if (
    qNorm === entry.normTitle ||
    qUrl === entry.hostNorm ||
    qUrl === entry.hostWithPort ||
    qUrl === entry.normDisplayUrl ||
    entry.hostStems.includes(qUrl)
  ) {
    best = 1000;
  }

  // 2. Prefix matches on title, host, stems, words, or aliases (len >= 2 for alias prefix)
  if (best < 1000) {
    if (entry.normTitle.startsWith(qNorm)) {
      best = Math.max(best, 880 - Math.min(40, entry.normTitle.length - qNorm.length));
    }
    if (entry.hostWithPort.startsWith(qUrl) || entry.normDisplayUrl.startsWith(qUrl)) {
      best = Math.max(best, 870 - Math.min(40, entry.normDisplayUrl.length - qUrl.length));
    }
    if (qCollapsed && entry.collapsedTitle.startsWith(qCollapsed)) {
      best = Math.max(best, 855 - Math.min(40, entry.collapsedTitle.length - qCollapsed.length));
    }

    for (let i = 0; i < entry.hostStems.length; i++) {
      const stem = entry.hostStems[i];
      if (stem.startsWith(qUrl)) {
        best = Math.max(best, 860 - Math.min(40, stem.length - qUrl.length));
      }
    }

    for (let i = 0; i < entry.titleWords.length; i++) {
      const word = entry.titleWords[i];
      if (word.startsWith(qNorm)) {
        best = Math.max(best, 820 - Math.min(40, word.length - qNorm.length));
      }
    }

    for (let i = 0; i < entry.aliases.length; i++) {
      const alias = entry.aliases[i];
      if (alias === qNorm) {
        best = Math.max(best, 840);
      } else if (qNorm.length >= 2 && alias.length >= 3 && alias.startsWith(qNorm)) {
        best = Math.max(best, 780 - Math.min(30, alias.length - qNorm.length));
      }
    }
  }

  // 3. Substring matches (requires >= 2 chars)
  if (best < 730 && qNorm.length >= 2) {
    if (entry.normTitle.includes(qNorm)) {
      best = Math.max(best, 720);
    }
    if (qUrl.length >= 2 && entry.normDisplayUrl.includes(qUrl)) {
      best = Math.max(best, 710);
    }
    if (qCollapsed.length >= 3 && entry.collapsedTitle.includes(qCollapsed)) {
      best = Math.max(best, 700);
    }
    for (let i = 0; i < entry.pathWords.length; i++) {
      if (entry.pathWords[i].startsWith(qUrl)) {
        best = Math.max(best, 730);
        break;
      }
    }
  }

  // 4. Subsequence & typo-tolerant Damerau-Levenshtein fuzzy matching
  // Max possible fuzzy score is 620, so skip completely if exact/prefix/substring already beat it
  if (best < 620 && qWords.length <= 2) {
    const fuzzyTargets = entry.fuzzyTargets || [
      entry.collapsedTitle,
      ...entry.hostStems,
      entry.hostNorm,
      ...entry.titleWords.filter((w) => w.length >= 3),
      ...entry.aliases.filter((a) => a.length >= 4)
    ];

    if (fuzzyQuery.length >= 3) {
      for (let i = 0; i < fuzzyTargets.length; i++) {
        const target = fuzzyTargets[i];
        if (!target) continue;
        best = Math.max(best, subsequenceScore(fuzzyQuery, target));
        if (fuzzyQuery.length >= 4) {
          best = Math.max(best, fuzzyScoreToken(fuzzyQuery, target));
        }
      }
    }

    if (!isSingleToken && qNorm.length >= 5) {
      best = Math.max(best, fuzzyScoreToken(qNorm, entry.normTitle));
    }
  }

  if (best === 0) return 0;
  return best + entry.priorityBonus;
}

export function scoreSiteCandidate(rawQuery, entry) {
  const pq = buildPreparedQuery(rawQuery);
  if (!pq) return 0;
  return scorePreparedCandidate(pq, entry);
}

export function searchSiteSuggestions(rawQuery, catalog, limit = 6) {
  if (!Array.isArray(catalog) || catalog.length === 0) return [];
  const pq = buildPreparedQuery(rawQuery);
  if (!pq || pq.qNorm.startsWith('!')) return [];

  const scored = [];
  for (let i = 0; i < catalog.length; i++) {
    const entry = catalog[i];
    const score = scorePreparedCandidate(pq, entry);
    if (score > 0) {
      scored.push({ entry, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.entry.title.localeCompare(b.entry.title);
  });

  const out = [];
  for (let i = 0; i < scored.length && out.length < limit; i++) {
    out.push(scored[i].entry);
  }
  return out;
}

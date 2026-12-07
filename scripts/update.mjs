// 許可リスト(channels.json)の番組の新着を YouTube の RSS から集めて data/videos.json に書く。
// GitHub Actions で定期的に動く。依存パッケージなし(Node 22 の fetch を使う)。
//
// channels.json の1件の書き方(どれか1つあればよい):
//   { "name": "表示名", "search": "検索ワード" }       → 最初に見つかったチャンネル
//   { "name": "表示名", "url": "https://www.youtube.com/@xxxx" }  (チャンネルや再生リストの URL)
//   { "name": "表示名", "id": "UC...." }               → チャンネル ID
//   { "name": "表示名", "playlist": "PL...." }         → 再生リスト
// 任意: "shorts": true でショート動画も含める(既定は含めない)
// 任意: "match": ["語1", "語2"] でタイトルにどれかを含む動画だけにする
// 任意: "max": 数 で、その番組は最新何本まで見られるか(既定は 5)
// search / url は初回にチャンネル ID に置き換えられ、channels.json に書き戻される。

import { readFile, writeFile, mkdir } from 'node:fs/promises';

const CHANNELS_FILE = 'channels.json';
const DATA_FILE = 'data/videos.json';
const DEFAULT_MAX = 5; // 番組ごとに最新何本まで見られるか(channels.json の max で個別に変更)

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36',
  'Accept-Language': 'ja-JP,ja;q=0.9',
  Cookie: 'CONSENT=YES+1; SOCS=CAI',
};

const CHANNEL_ID = /UC[\w-]{22}/;

async function get(url, opts = {}) {
  const res = await fetch(url, { headers: HEADERS, ...opts });
  return res;
}

async function getText(url) {
  const res = await get(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}

// search / url をチャンネル ID か再生リスト ID に変える
async function resolve(entry) {
  if (entry.id || entry.playlist) return false;

  if (entry.url) {
    const u = new URL(entry.url);
    const list = u.searchParams.get('list');
    if (list) {
      entry.playlist = list;
    } else {
      const direct = u.pathname.match(/\/channel\/(UC[\w-]{22})/);
      if (direct) {
        entry.id = direct[1];
      } else {
        const html = await getText(entry.url);
        const m =
          html.match(/<meta itemprop="identifier" content="(UC[\w-]{22})"/) ||
          html.match(/"externalId":"(UC[\w-]{22})"/) ||
          html.match(/"channelId":"(UC[\w-]{22})"/);
        if (!m) throw new Error(`URL からチャンネルが見つかりません: ${entry.url}`);
        entry.id = m[1];
      }
    }
    return true;
  }

  if (entry.search) {
    // sp=EgIQAg%3D%3D は「チャンネル」で絞り込む指定
    const url =
      'https://www.youtube.com/results?sp=EgIQAg%253D%253D&search_query=' +
      encodeURIComponent(entry.search);
    const html = await getText(url);
    const m = html.match(/"channelRenderer":\{"channelId":"(UC[\w-]{22})"/) || html.match(/"channelId":"(UC[\w-]{22})"/);
    if (!m) throw new Error(`検索で見つかりません: ${entry.search}`);
    entry.id = m[1];
    entry.resolvedFrom = `search: ${entry.search}`;
    delete entry.search;
    return true;
  }

  throw new Error(`id / playlist / url / search のどれかが必要です: ${JSON.stringify(entry)}`);
}

function decode(s) {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

function parseFeed(xml) {
  const feedTitle = decode((xml.match(/<title>([^<]*)<\/title>/) || [])[1] || '');
  const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => ({
    id: (e.match(/<yt:videoId>([^<]+)<\/yt:videoId>/) || [])[1],
    title: decode((e.match(/<title>([^<]*)<\/title>/) || [])[1] || ''),
    published: (e.match(/<published>([^<]+)<\/published>/) || [])[1],
  }));
  return { feedTitle, entries: entries.filter((e) => e.id) };
}

// /shorts/ID がそのまま開ければショート動画、通常動画は /watch にリダイレクトされる
async function isShort(id) {
  try {
    const res = await get(`https://www.youtube.com/shorts/${id}`, { method: 'HEAD', redirect: 'manual' });
    return res.status === 200;
  } catch {
    return false;
  }
}

function keyOf(entry) {
  return entry.id || entry.playlist;
}

async function main() {
  const channels = JSON.parse(await readFile(CHANNELS_FILE, 'utf8'));
  let old = { videos: [] };
  try {
    old = JSON.parse(await readFile(DATA_FILE, 'utf8'));
  } catch {}
  const known = new Map(old.videos.map((v) => [v.id, v]));

  const errors = [];
  const outChannels = [];
  let channelsChanged = false;
  const fresh = new Map();

  for (const entry of channels) {
    const label = entry.name || JSON.stringify(entry);
    try {
      if (await resolve(entry)) channelsChanged = true;
      const key = keyOf(entry);
      const feedUrl = entry.playlist
        ? `https://www.youtube.com/feeds/videos.xml?playlist_id=${entry.playlist}`
        : `https://www.youtube.com/feeds/videos.xml?channel_id=${entry.id}`;
      const { feedTitle, entries } = parseFeed(await getText(feedUrl));
      if (feedTitle && entry.title !== feedTitle) {
        entry.title = feedTitle; // 実際のチャンネル名(合っているか確認用)
        channelsChanged = true;
      }
      outChannels.push({ key, name: entry.name || feedTitle, title: feedTitle });

      for (const e of entries) {
        const prev = known.get(e.id);
        const short = prev && typeof prev.short === 'boolean' ? prev.short : await isShort(e.id);
        fresh.set(e.id, { ...e, channel: key, short });
      }
      console.log(`✓ ${label} (${feedTitle}): ${entries.length} 件`);
    } catch (err) {
      console.error(`✗ ${label}: ${err.message}`);
      errors.push(`${label}: ${err.message}`);
      // 失敗したチャンネルは前回のデータを残す
      const key = keyOf(entry);
      if (key) outChannels.push({ key, name: entry.name || key, title: entry.title || '' });
    }
  }

  const allowed = new Map(
    channels.map((c) => [keyOf(c), c]).filter(([k]) => k),
  );
  // 前回分とマージ(許可リストから外した番組は消える)
  const merged = new Map();
  for (const v of old.videos) if (allowed.has(v.channel)) merged.set(v.id, v);
  for (const [id, v] of fresh) merged.set(id, v);

  const eligible = new Map(); // 番組 → 条件に合う動画
  for (const v of merged.values()) {
    const c = allowed.get(v.channel);
    if (v.short && !c.shorts) continue;
    if (c.match && !c.match.some((w) => v.title.includes(w))) continue;
    if (!eligible.has(v.channel)) eligible.set(v.channel, []);
    eligible.get(v.channel).push(v);
  }
  const newest = (a, b) => b.published.localeCompare(a.published);
  const videos = [...eligible.entries()]
    .flatMap(([key, list]) => list.sort(newest).slice(0, allowed.get(key).max ?? DEFAULT_MAX))
    .sort(newest);

  const data = { channels: outChannels, errors, videos };
  const before = JSON.stringify({ ...old, checkedAt: undefined });
  const after = JSON.stringify({ ...data, checkedAt: undefined });
  data.checkedAt = before === after && old.checkedAt ? old.checkedAt : new Date().toISOString();

  await mkdir('data', { recursive: true });
  await writeFile(DATA_FILE, JSON.stringify(data, null, 1) + '\n');
  if (channelsChanged) await writeFile(CHANNELS_FILE, JSON.stringify(channels, null, 2) + '\n');
  console.log(`合計 ${videos.length} 本${errors.length ? `、エラー ${errors.length} 件` : ''}`);
}

main();

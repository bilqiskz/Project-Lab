// Shareable Diary & Gift Card URL codec + 50-word validator

export const MAX_MESSAGE_WORDS = 50;

export function countWords(text) {
  const trimmed = (text || '').trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function clampToMaxWords(text, maxWords = MAX_MESSAGE_WORDS) {
  const tokens = (text || '').trim().split(/\s+/).filter(Boolean);
  if (tokens.length <= maxWords) return text;
  return tokens.slice(0, maxWords).join(' ');
}

function uint8ToBase64Url(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUint8(str) {
  let b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4 !== 0) b64 += '=';
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function compressBytes(bytes) {
  if (typeof CompressionStream === 'undefined') {
    return { compressed: false, data: bytes };
  }
  try {
    const cs = new CompressionStream('deflate-raw');
    const writer = cs.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const out = await new Response(cs.readable).arrayBuffer();
    return { compressed: true, data: new Uint8Array(out) };
  } catch {
    return { compressed: false, data: bytes };
  }
}

async function decompressBytes(bytes) {
  if (typeof DecompressionStream === 'undefined') {
    return bytes;
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(bytes);
  writer.close();
  const out = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(out);
}

const SPECIES_CODE = { rose: 'r', marigold: 'm', jasmine: 'j', tulip: 't', wildflower: 'w' };
const CODE_SPECIES = { r: 'rose', m: 'marigold', j: 'jasmine', t: 'tulip', w: 'wildflower' };

export async function encodeSharePayload({
  cardType,
  title,
  to,
  from,
  message,
  wrapColor,
  wrapShape,
  ribbonColor,
  stems,
}) {
  const palette = [];
  const paletteMap = new Map();

  const encodedStems = (stems || []).slice(0, 10).map((s) => {
    const img = s.shareDataUrl || s.dataUrl;
    let idx = paletteMap.get(img);
    if (idx === undefined) {
      idx = palette.length;
      palette.push(img);
      paletteMap.set(img, idx);
    }
    return [idx, SPECIES_CODE[s.species] || 'w'];
  });

  const payload = {
    v: 2,
    t: cardType === 'gift' ? 'g' : 'd',
    ti: (title || '').trim().slice(0, 60),
    to: (to || '').trim().slice(0, 60),
    fr: (from || '').trim().slice(0, 40),
    ms: clampToMaxWords(message || '', MAX_MESSAGE_WORDS),
    wc: wrapColor || 'none',
    ws: wrapShape || 'classic',
    rc: ribbonColor || 'terracotta',
    p: palette,
    s: encodedStems,
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  const { compressed, data } = await compressBytes(jsonBytes);
  return `${compressed ? 'z' : 'r'}.${uint8ToBase64Url(data)}`;
}

export async function decodeSharePayload(token) {
  if (!token || typeof token !== 'string') return null;
  try {
    let compressed = false;
    let body = token;
    if (token.startsWith('z.')) {
      compressed = true;
      body = token.slice(2);
    } else if (token.startsWith('r.')) {
      body = token.slice(2);
    }
    const raw = base64UrlToUint8(body);
    const bytes = compressed ? await decompressBytes(raw) : raw;
    const json = JSON.parse(new TextDecoder().decode(bytes));
    if (!json || !Array.isArray(json.p) || !Array.isArray(json.s)) return null;

    const stems = json.s.slice(0, 10).map((entry, idx) => ({
      id: `shared-${idx + 1}`,
      dataUrl: json.p[entry[0]] || '',
      shareDataUrl: json.p[entry[0]] || '',
      species: CODE_SPECIES[entry[1]] || 'wildflower',
    })).filter((s) => Boolean(s.dataUrl));

    return {
      cardType: json.t === 'g' ? 'gift' : 'diary',
      title: json.ti || '',
      to: json.to || '',
      from: json.fr || '',
      message: clampToMaxWords(json.ms || '', MAX_MESSAGE_WORDS),
      wrapColor: json.wc || 'none',
      wrapShape: json.ws || 'classic',
      ribbonColor: json.rc || 'terracotta',
      stems,
    };
  } catch (err) {
    console.error('Failed to decode share link:', err);
    return null;
  }
}

export function buildShowcaseUrl(token) {
  return `${window.location.origin}${window.location.pathname}#flowa=${token}`;
}

export function readShareTokenFromLocation() {
  const hash = window.location.hash || '';
  if (hash.startsWith('#flowa=')) return decodeURIComponent(hash.slice('#flowa='.length));
  return null;
}

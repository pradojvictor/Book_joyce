// Tradução automática para o português do Brasil (do inglês, espanhol, francês…) com o MyMemory
// (https://mymemory.translated.net/doc/spec.php): grátis, sem chave, CORS liberado.
//
// Limite gratuito: cerca de 5 mil caracteres por dia por conexão (umas 4–6 sinopses).
// Por isso cada tradução fica guardada no aparelho e o mesmo livro não gasta o limite de novo.

const ENDPOINT = 'https://api.mymemory.translated.net/get';
const MAX_CHUNK = 450; // o MyMemory aceita até ~500 caracteres por pedido
const CACHE_PREFIX = 'traducao:v1:';

export class TranslationQuotaError extends Error {
  constructor() {
    super('O limite diário de tradução gratuita acabou.');
    this.name = 'TranslationQuotaError';
  }
}

/**
 * Traduz a sinopse de um livro, usando a cópia guardada quando existir.
 * @param {string} bookId usado como chave do cache
 * @param {string} text sinopse em outro idioma
 * @param {{ from?: string, signal?: AbortSignal }} [options] from: idioma da sinopse ("en", "es"…)
 * @returns {Promise<string>}
 */
export async function translateDescription(bookId, text, { from = 'en', signal } = {}) {
  const cached = getCachedTranslation(bookId, text);
  if (cached) return cached;
  const translated = await translateToPortuguese(text, { from, signal });
  saveTranslation(bookId, text, translated);
  return translated;
}

/** Tradução guardada neste aparelho (ou null). Só vale se a sinopse original for a mesma. */
export function getCachedTranslation(bookId, text) {
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_PREFIX + bookId) ?? 'null');
    return saved && saved.source === hash(text) ? saved.text : null;
  } catch {
    return null;
  }
}

function saveTranslation(bookId, text, translated) {
  try {
    localStorage.setItem(CACHE_PREFIX + bookId, JSON.stringify({ source: hash(text), text: translated }));
  } catch {
    // sem espaço ou modo privado: só não guarda
  }
}

/**
 * Traduz um texto de qualquer tamanho: divide em parágrafos e frases,
 * traduz os pedaços e junta de volta.
 */
export async function translateToPortuguese(text, { from = 'en', signal } = {}) {
  const paragraphs = splitForTranslation(text);
  const translated = await Promise.all(
    paragraphs.map(async (chunks) => {
      const parts = await Promise.all(chunks.map((chunk) => translateChunk(chunk, from, signal)));
      return parts.join(' ');
    }),
  );
  return translated.join('\n\n');
}

/**
 * Divide em parágrafos e cada parágrafo em pedaços de até `max` caracteres,
 * sem cortar frases (nem palavras, se uma frase for grande demais).
 * @returns {string[][]} pedaços por parágrafo
 */
export function splitForTranslation(text, max = MAX_CHUNK) {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean)
    .map((paragraph) => {
      const pieces = paragraph.split(/(?<=[.!?…])\s+/).flatMap((sentence) => splitLong(sentence, max));
      const chunks = [];
      let current = '';
      for (const piece of pieces) {
        if (current && current.length + 1 + piece.length > max) {
          chunks.push(current);
          current = piece;
        } else {
          current = current ? `${current} ${piece}` : piece;
        }
      }
      if (current) chunks.push(current);
      return chunks;
    });
}

function splitLong(sentence, max) {
  if (sentence.length <= max) return [sentence];
  const out = [];
  let current = '';
  for (const word of sentence.split(/\s+/)) {
    if (current && current.length + 1 + word.length > max) {
      out.push(current);
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) out.push(current);
  return out;
}

async function translateChunk(chunk, from, signal) {
  const params = new URLSearchParams({ q: chunk, langpair: `${from}|pt-BR` });
  const res = await fetch(`${ENDPOINT}?${params}`, { signal });
  if (res.status === 429) throw new TranslationQuotaError();
  if (!res.ok) throw new Error(`Tradutor respondeu ${res.status}`);

  const data = await res.json();
  const status = Number(data.responseStatus);
  const translated = data.responseData?.translatedText ?? '';
  if (data.quotaFinished || status === 429 || /MYMEMORY WARNING/i.test(translated)) {
    throw new TranslationQuotaError();
  }
  if (status !== 200 || !translated) {
    throw new Error(`Tradutor falhou (${data.responseStatus}): ${data.responseDetails ?? ''}`);
  }
  return decodeEntities(translated);
}

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'" };

function decodeEntities(text) {
  return text
    .replace(/&(amp|lt|gt|quot|apos|#39);/g, (m) => ENTITIES[m])
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
}

// Hash curto (djb2) só para saber se a sinopse mudou desde a tradução.
function hash(text) {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

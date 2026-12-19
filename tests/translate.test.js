import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { detectLanguage } from '../src/lib/language.js';
import {
  getCachedTranslation,
  splitForTranslation,
  TranslationQuotaError,
  translateDescription,
  translateToPortuguese,
} from '../src/services/translate.js';

// localStorage de mentira (os testes rodam no Node).
function fakeStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    clear: () => data.clear(),
  };
}

// Tradutor de mentira: devolve "[pt] <texto>" e guarda os pedidos.
function mockTranslator(respond = (q) => ({ responseStatus: 200, responseData: { translatedText: `[pt] ${q}` } })) {
  const fetch = vi.fn(async (url) => {
    const q = new URL(url).searchParams.get('q');
    return { ok: true, status: 200, json: async () => respond(q) };
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

beforeEach(() => vi.stubGlobal('localStorage', fakeStorage()));
afterEach(() => vi.unstubAllGlobals());

describe('detectLanguage', () => {
  it('português, inglês ou não dá para saber', () => {
    expect(detectLanguage('Bibiana e Belonísia são filhas de trabalhadores de uma fazenda no Sertão da Bahia.')).toBe('pt');
    expect(detectLanguage('Turning the envelope over, his hand trembling, Harry saw a purple wax seal.')).toBe('en');
    expect(detectLanguage('Watchmen')).toBe('unknown');
    expect(detectLanguage('El principito es una novela corta del escritor francés, que cuenta la historia de un piloto y de un niño.')).toBe('es');
    expect(detectLanguage('Esta é a história de um menino que está sempre no mundo da lua, e da vida que ele leva com a avó.')).toBe('pt');
    expect(detectLanguage('A Game of Thrones is the first book of the series.')).toBe('en');
    expect(detectLanguage('O primeiro livro da série, com dragões.')).toBe('pt');
    expect(detectLanguage('')).toBe('unknown');
  });
});

describe('splitForTranslation', () => {
  it('mantém parágrafos e junta frases até o limite', () => {
    const text = 'One. Two. Three.\n\nFour.\nStill four.';
    expect(splitForTranslation(text, 11)).toEqual([['One. Two.', 'Three.'], ['Four.', 'Still four.']]);
    expect(splitForTranslation(text)).toEqual([['One. Two. Three.'], ['Four. Still four.']]);
  });

  it('frase maior que o limite é cortada entre palavras', () => {
    const chunks = splitForTranslation('aaaa bbbb cccc dddd', 9)[0];
    expect(chunks).toEqual(['aaaa bbbb', 'cccc dddd']);
    expect(chunks.every((c) => c.length <= 9)).toBe(true);
  });
});

describe('translateToPortuguese', () => {
  it('pede en → pt-BR por pedaço e remonta o texto', async () => {
    const fetch = mockTranslator();
    const out = await translateToPortuguese('First paragraph.\n\nSecond paragraph.');

    expect(out).toBe('[pt] First paragraph.\n\n[pt] Second paragraph.');
    expect(fetch).toHaveBeenCalledTimes(2);
    const url = new URL(fetch.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe('https://api.mymemory.translated.net/get');
    expect(url.searchParams.get('langpair')).toBe('en|pt-BR');
  });

  it('traduz de outro idioma quando informado', async () => {
    const fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ responseStatus: 200, responseData: { translatedText: 'Olá.' } }) }));
    vi.stubGlobal('fetch', fetch);
    expect(await translateToPortuguese('Hola.', { from: 'es' })).toBe('Olá.');
    expect(new URL(fetch.mock.calls[0][0]).searchParams.get('langpair')).toBe('es|pt-BR');
  });

  it('decodifica entidades HTML da resposta', async () => {
    mockTranslator(() => ({ responseStatus: 200, responseData: { translatedText: 'O &quot;menino&quot; que &#39;sobreviveu&#39; &amp; mais' } }));
    expect(await translateToPortuguese('x')).toBe(`O "menino" que 'sobreviveu' & mais`);
  });

  it('limite diário acabou → TranslationQuotaError', async () => {
    mockTranslator(() => ({
      responseStatus: 429,
      quotaFinished: true,
      responseData: { translatedText: 'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY.' },
    }));
    await expect(translateToPortuguese('Hello there.')).rejects.toBeInstanceOf(TranslationQuotaError);

    vi.unstubAllGlobals();
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 429, json: async () => ({}) })));
    await expect(translateToPortuguese('Hello there.')).rejects.toBeInstanceOf(TranslationQuotaError);
  });

  it('outros erros viram exceção comum', async () => {
    mockTranslator(() => ({ responseStatus: 403, responseDetails: 'INVALID LANGUAGE PAIR', responseData: {} }));
    await expect(translateToPortuguese('Hello.')).rejects.toThrow('INVALID LANGUAGE PAIR');
  });
});

describe('translateDescription (com cache no aparelho)', () => {
  it('traduz uma vez e depois usa a cópia guardada', async () => {
    const fetch = mockTranslator();
    expect(await translateDescription('ol:OL1W', 'A story.')).toBe('[pt] A story.');
    expect(await translateDescription('ol:OL1W', 'A story.')).toBe('[pt] A story.');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(getCachedTranslation('ol:OL1W', 'A story.')).toBe('[pt] A story.');
  });

  it('se a sinopse original mudar, traduz de novo', async () => {
    const fetch = mockTranslator();
    await translateDescription('ol:OL1W', 'Old text.');
    expect(getCachedTranslation('ol:OL1W', 'New text.')).toBeNull();
    expect(await translateDescription('ol:OL1W', 'New text.')).toBe('[pt] New text.');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('sem localStorage (modo privado) continua traduzindo', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('bloqueado');
      },
      setItem: () => {
        throw new Error('bloqueado');
      },
    });
    mockTranslator();
    expect(await translateDescription('ol:OL1W', 'Hi.')).toBe('[pt] Hi.');
  });
});

describe('translateDescription (com cópia na conta)', () => {
  const store = (saved = null) => ({
    get: vi.fn(async () => saved),
    set: vi.fn(async () => {}),
  });

  it('usa a tradução guardada na conta (de outro aparelho) sem chamar o tradutor', async () => {
    const fetch = mockTranslator();
    const first = store();
    await translateDescription('ol:OL9W', 'A tale.', { store: first });
    const saved = first.set.mock.calls[0][1];
    expect(saved).toMatchObject({ text: '[pt] A tale.', from: 'en' });

    localStorage.clear(); // "outro aparelho"
    const other = store(saved);
    expect(await translateDescription('ol:OL9W', 'A tale.', { store: other })).toBe('[pt] A tale.');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(getCachedTranslation('ol:OL9W', 'A tale.')).toBe('[pt] A tale.'); // e guarda neste aparelho
  });

  it('cópia da conta de outra sinopse não vale; conta fora do ar não atrapalha', async () => {
    const fetch = mockTranslator();
    const old = store({ source: 'outra', text: 'velha' });
    expect(await translateDescription('ol:OL9W', 'New tale.', { store: old })).toBe('[pt] New tale.');

    localStorage.clear();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const broken = { get: vi.fn(async () => { throw new Error('offline'); }), set: vi.fn(async () => { throw new Error('offline'); }) };
    expect(await translateDescription('ol:OL9W', 'Other tale.', { store: broken })).toBe('[pt] Other tale.');
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

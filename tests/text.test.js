import { describe, expect, it } from 'vitest';
import { authorsText, firstName, loginErrorMessage, plural, statusMessage } from '../src/lib/text.js';

describe('textos', () => {
  it('plural', () => {
    expect(plural(0, 'livro', 'livros')).toBe('0 livros');
    expect(plural(1, 'livro', 'livros')).toBe('1 livro');
    expect(plural(1546, 'livro', 'livros')).toBe('1.546 livros');
  });

  it('primeiro nome', () => {
    expect(firstName({ displayName: '  Joyce Maria Silva ' })).toBe('Joyce');
    expect(firstName({ displayName: null, email: 'leitora@example.com' })).toBe('leitora');
    expect(firstName(null)).toBe('');
  });

  it('autores', () => {
    expect(authorsText([])).toBe('Autor desconhecido');
    expect(authorsText(['A'])).toBe('A');
    expect(authorsText(['A', 'B'])).toBe('A e B');
    expect(authorsText(['A', 'B', 'C'])).toBe('A e outros');
  });

  it('mensagem depois de mudar status', () => {
    const book = { title: 'O Hobbit' };
    expect(statusMessage(book, { owned: true }, { owned: true })).toBe('“O Hobbit” está na sua biblioteca');
    expect(statusMessage(book, { wishlist: true }, { wishlist: true })).toBe('“O Hobbit” entrou na lista de desejos');
    expect(statusMessage(book, { read: false }, { owned: true })).toBe('“O Hobbit” marcado como não lido');
    expect(statusMessage(book, { wishlist: false }, null)).toBe('“O Hobbit” saiu das suas listas');
  });

  it('erros de login', () => {
    expect(loginErrorMessage({ code: 'auth/popup-closed-by-user' })).toBeNull();
    expect(loginErrorMessage({ code: 'auth/popup-blocked' })).toMatch(/pop-ups/);
    expect(loginErrorMessage({ code: 'auth/qualquer' })).toBe('Não foi possível entrar. Tente de novo.');
  });
});

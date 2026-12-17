import { useState } from 'react';
import { coverUrl } from '../services/openLibrary.js';

// Capas "de mentira" para livro sem capa: cor estável a partir do ID.
const SPINE_COLORS = ['#7a3b2e', '#2f5d50', '#3d4a6b', '#6b4f2a', '#5a3d5c', '#2d5463', '#7d5a2c', '#4b5d32'];

function colorFor(id = '') {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return SPINE_COLORS[hash % SPINE_COLORS.length];
}

/**
 * Capa do livro com proporção 2:3. Sem capa (ou se a imagem falhar),
 * desenha uma capa com título e autor.
 */
export function BookCover({ book, size = 'M', className = '', eager = false }) {
  const [failed, setFailed] = useState(false);
  const src = failed ? null : coverUrl(book.coverId, size);

  return (
    <div className={`cover ${className}`}>
      {src ? (
        <img
          src={src}
          alt=""
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="cover__placeholder" style={{ '--cover-color': colorFor(book.id) }}>
          <span className="cover__title">{book.title}</span>
          {book.authors?.[0] && <span className="cover__author">{book.authors[0]}</span>}
        </div>
      )}
    </div>
  );
}

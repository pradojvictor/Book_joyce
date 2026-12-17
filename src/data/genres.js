// Filtros de gênero da busca: nome em português na tela, "subject" em inglês na Open Library.
// Os números são quantos livros com edição em português cada um tinha em dez/2026,
// só para mostrar que todos retornam resultado.
export const GENRES = [
  { label: 'Fantasia', subject: 'fantasy' }, //               546
  { label: 'Romance', subject: 'romance' }, //               1.256
  { label: 'Ficção científica', subject: 'science fiction' }, // 426
  { label: 'Terror', subject: 'horror' }, //                  224
  { label: 'Mistério', subject: 'mystery' }, //               450
  { label: 'Suspense', subject: 'thriller' }, //              285
  { label: 'Ficção histórica', subject: 'historical fiction' }, // 433
  { label: 'Jovem adulto', subject: 'young adult fiction' }, // 176
  { label: 'Infantil', subject: "children's fiction" }, //    792
  { label: 'Literatura brasileira', subject: 'brazilian literature' }, // 4.512
  { label: 'Clássicos', subject: 'classics' }, //             381
  { label: 'Quadrinhos', subject: 'comics' }, //              549
  { label: 'Poesia', subject: 'poetry' }, //                5.437
  { label: 'Humor', subject: 'humor' }, //                    864
  { label: 'Biografia', subject: 'biography' }, //         12.025
  { label: 'História', subject: 'history' }, //            53.165
  { label: 'Filosofia', subject: 'philosophy' }, //         3.516
  { label: 'Psicologia', subject: 'psychology' }, //        1.883
  { label: 'Autoajuda', subject: 'self-help' }, //             89
];

// 'new' (mais recentes) ficou de fora: traz muito livro obscuro/autopublicado.
export const SORT_OPTIONS = [
  { label: 'Mais lidos', value: 'readinglog' },
  { label: 'Em alta', value: 'trending' },
  { label: 'Melhor avaliados', value: 'rating' },
  { label: 'Relevância', value: 'relevance' },
];

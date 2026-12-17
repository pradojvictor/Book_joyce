# Minha Biblioteca

Site de livros com login Google: biblioteca (adquiridos), lidos, lista de desejos e busca.

- **Busca:** [Open Library](https://openlibrary.org/developers/api) — grátis, sem chave.
- **Login e listas:** Firebase (plano Spark, gratuito) — Google Sign-In + Firestore.

## Estrutura

```
src/
  App.jsx                 login → abas Biblioteca (#/), Desejos (#/desejos), Buscar (#/buscar)
  pages/                  LibraryPage (mural de capas: lidos coloridos, não lidos em cinza),
                          WishlistPage, SearchPage
  components/             ficha do livro (BookSheet), botões Quero/Tenho/Já li, navegação,
                          LibraryProvider (lista em tempo real + ações), avisos
  hooks/                  useAuth, useHashTab, useBookSearch
  styles.css              visual (papel e tinta; fontes Fraunces + Inter)
  config/firebase.js      inicializa Firebase (lê .env.local)
  services/openLibrary.js searchBooks, getBookDetails, coverUrl
  services/auth.js        signInWithGoogle, logout, watchUser
  services/library.js     watchMyBooks, setBookStatus, addToWishlist, markOwned, markRead, removeBook
  services/bookStatus.js  regras do status (comprou → sai dos desejos etc.)
  data/genres.js          filtros de gênero (PT → subject da Open Library)
firestore.rules           cada pessoa só acessa users/{uid}/books
tests/                    *.test.js rodam com `npm test`; *.rules.test.js e *.emulator.test.js precisam dos emuladores
```

**Sinopse em português:** a ficha do livro procura primeiro uma sinopse original em português
(edição brasileira escolhida na busca → sinopse da obra, se já estiver em português → outra edição
brasileira → edição de Portugal). Se só houver em inglês, traduz com o
[MyMemory](https://mymemory.translated.net) (grátis, sem chave; ~5 mil caracteres por dia por
conexão) e guarda a tradução no aparelho (`localStorage`, chave `traducao:v1:<id>`).
Código em `src/services/openLibrary.js` (`getBookDetails`) e `src/services/translate.js`.

Cada livro salvo é um documento `users/{uid}/books/ol:OL27482W` com
`title, authors, coverId, editionKey, owned, read, wishlist, addedAt, updatedAt`.
A capa sai do `coverId` (`coverUrl()`), sem chamar a API.

## Configurar o Firebase (uma vez)

1. Em <https://console.firebase.google.com>, **Adicionar projeto** (o Google Analytics pode ficar desligado).
2. **Authentication → Começar → Método de login → Google → Ativar** e salvar.
3. **Firestore Database → Criar banco de dados**, modo **produção**, local `southamerica-east1` (São Paulo).
4. **Configurações do projeto → Seus apps → Web (`</>`)**, registre o app e copie os valores do `firebaseConfig`.
5. Copie `.env.example` para `.env.local` e preencha.
6. Troque `seu-projeto` pelo ID do projeto em `.firebaserc`.
7. Publique as regras de segurança:

   ```bash
   npx firebase login
   npx firebase deploy --only firestore:rules
   ```

Se o site for publicado fora do Firebase Hosting, adicione o domínio em
**Authentication → Configurações → Domínios autorizados**.

## Comandos

```bash
npm run dev             # site local usando o Firebase de verdade (.env.local)
npm run dev:emulators   # site local com login e banco de mentira (.env.emulators); UI dos emuladores em http://127.0.0.1:4000
npm test                # testes da busca e das regras de status
npm run test:emulators  # testa firestore.rules + login/lista de ponta a ponta nos emuladores
npm run deploy          # build + publica site e regras no Firebase Hosting
```

Os comandos com `emulators` precisam de **Java 25 ou mais novo** (exigência do Firebase CLI 16).
Sem Homebrew, instale o Temurin 25 pelo `.pkg` de <https://adoptium.net>.
No modo emulador, o login abre uma tela de teste do Firebase em vez da tela do Google.

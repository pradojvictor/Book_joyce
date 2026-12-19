# Minha Biblioteca

Site de livros com login Google: biblioteca (adquiridos), lendo agora, lidos, lista de desejos e busca.
Funciona como app no celular ("Adicionar à tela de início") e abre a estante mesmo sem internet.

**O que dá para fazer**

- **Biblioteca:** mural de capas (lidos coloridos, não lidos em cinza), procurar na estante,
  ordenar por mais recentes, título ou autor, prateleira **Lendo agora** e **meta de leitura do ano**
  (conta os livros com data "Terminei em" no ano).
- **Ficha do livro:** Quero / Tenho / Lendo / Já li, **nota em estrelas**, **data em que terminou** e
  **anotações** (salvam sozinhas), e **onde comprar** (Amazon e Estante Virtual) se ainda não tem.
- **Desejos:** links de compra em cada livro e **lista de presentes**: um link só de leitura para a
  família ver os desejos (sem login; mostra só título, autor e capa; dá para desativar).
- **Buscar:** texto, gênero ou **ISBN**, **código de barras pela câmera** (diz na hora se você já tem
  o livro) e **adicionar livro à mão** (capa desenhada com o título).
- O mesmo livro não aparece duas vezes: um livro salvo pela Open Library é reconhecido quando aparece
  pelo Google Books (e vice-versa), pelo título e sobrenome do autor.

- **Busca:** [Open Library](https://openlibrary.org/developers/api) (grátis, sem chave) +
  [Google Books](https://developers.google.com/books) (grátis, com chave; opcional — sem a chave o site usa só a Open Library).
- **Login e listas:** Firebase (plano Spark, gratuito) — Google Sign-In + Firestore.

## Estrutura

```
src/
  App.jsx                 login → abas Biblioteca (#/), Desejos (#/desejos), Buscar (#/buscar);
                          lista de presentes pública em #/presentes/{id} (não precisa de login)
  pages/                  LibraryPage (mural, busca/ordem na estante, Lendo agora, meta do ano),
                          WishlistPage, SearchPage, GiftListPage
  components/             ficha do livro (BookSheet: nota, anotações, onde comprar), botões
                          Quero/Tenho/Lendo/Já li, navegação, LibraryProvider (lista em tempo real +
                          ações), avisos, ShareDialog, ScannerDialog, ManualBookDialog
  lib/bookKeys.js         chave título + autor para reconhecer o mesmo livro nas duas APIs
  lib/barcode.js          leitor de código de barras (o do navegador ou, no iPhone, um em WebAssembly)
  components/EditChecks.jsx modo "Editar": caixinhas Quero / Tenho / Já li por cima das capas (Biblioteca)
                          e em cada linha (Desejos); salvam na hora e a lista fica parada até "Concluir"
  hooks/                  useAuth, useHashTab, useBookSearch, useTheme, useEditMode
  components/LampPull.jsx cordinha de abajur que troca o tema: claro → céu → escuro (clique ou arraste)
  styles.css              visual (papel e tinta; temas claro, céu #84b3ce e escuro; fontes Newsreader + Inter)
  config/firebase.js      inicializa Firebase (lê .env.local)
  services/books.js       junta as duas APIs: searchAll, getDetails, coverSrc
  services/openLibrary.js searchBooks, getBookDetails, coverUrl
  services/googleBooks.js searchGoogleBooks, getGoogleBookDetails, findPortugueseDescription
  services/translate.js   tradução automática da sinopse (MyMemory)
  services/translationStore.js traduções guardadas na conta (valem em todos os aparelhos)
  services/share.js       lista de presentes (shares/{id})
  services/auth.js        signInWithGoogle, logout, watchUser
  services/library.js     watchMyBooks, setBookStatus, updateBookNotes, perfil (meta do ano), livro à mão
  services/bookStatus.js  regras do status (comprou → sai dos desejos etc.)
  data/genres.js          filtros de gênero (PT → subject da Open Library)
firestore.rules           cada pessoa só acessa users/{uid}/…; shares/{id} qualquer um lê pelo link
vite.config.js            React + app instalável (vite-plugin-pwa: manifesto, ícones, modo offline)
public/                   ícones do app (192, 512, maskable, apple-touch-icon)
tests/                    *.test.js rodam com `npm test`; *.rules.test.js e *.emulator.test.js precisam dos emuladores
```

**Como as duas APIs se completam** (`src/services/books.js`):

- **Busca com texto:** consulta as duas ao mesmo tempo e intercala os resultados (com "só em
  português", tira o que o Google marcou com outro idioma). Livro que está nas duas aparece uma vez,
  como o da Open Library, com a capa do Google se faltar. Se uma API falhar, mostra o que a outra trouxe.
- **Outros idiomas:** a busca é só em português. Se a busca digitada não achar nada, ela busca
  sozinha em outros idiomas e avisa. O interruptor **Outros idiomas** (e o atalho "Não achou?")
  busca em todos os idiomas de propósito. Livros em português ou inglês vêm primeiro, e quem não
  tem edição em português ganha uma etiqueta com o idioma ("Inglês") na capa. A sinopse em inglês,
  espanhol, francês etc. é traduzida automaticamente.
- **Busca só por gênero:** só a Open Library ("mais lidos" do gênero). O `subject:` do Google é em
  inglês e, nesse caso, traz quase só livros em inglês ou desconhecidos.
- **Sinopse em português**, nesta ordem: Open Library (edição brasileira → obra em português → outra
  edição brasileira) → Google Books (pelo ISBN da edição ou título + autor; descarta trecho do próprio
  livro, adaptação em quadrinhos e outro idioma, tira o anúncio da edição e prefere o português do
  Brasil) → edição de
  Portugal → tradução automática do inglês com o [MyMemory](https://mymemory.translated.net)
  (grátis, ~5 mil caracteres por dia por conexão; a tradução fica guardada no aparelho e na conta,
  então o mesmo livro não gasta o limite de novo em outro aparelho).

Cada livro salvo é um documento `users/{uid}/books/{id}`, com `id` `ol:OL27482W` (Open Library),
`gb:zyTCAlFPjgYC` (Google Books) ou `mn:…` (adicionado à mão), e os campos
`title, authors, coverId, coverUrl, editionKey, owned, read, wishlist, reading, rating, notes, readAt,
addedAt, updatedAt`. A capa sai do `coverId` (Open Library) ou do `coverUrl` (Google), sem chamar a API.

Outros documentos: `users/{uid}` (meta do ano e o link de presentes ativo),
`users/{uid}/translations/{id}` (sinopses traduzidas) e `shares/{id}` (lista de presentes pública:
o primeiro nome, o ID da conta de quem criou, e título, autor e capa de cada desejo; o ID do link é
aleatório, e ninguém consegue listar os links).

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

### Google Books (opcional)

1. No [Google Cloud](https://console.cloud.google.com), no mesmo projeto, ative a **Books API**.
2. **Credenciais → Criar credenciais → Chave de API**. Restrinja a chave à **Books API** e aos
   endereços do site (`https://<projeto>.web.app/*`, `https://<projeto>.firebaseapp.com/*`,
   `http://localhost:5173/*`, `http://localhost:5180/*`).
3. Coloque em `VITE_GOOGLE_BOOKS_API_KEY` no `.env.local`. O limite grátis é de 1.000 consultas por dia.

Se o site for publicado fora do Firebase Hosting, adicione o domínio em
**Authentication → Configurações → Domínios autorizados**.

## Instalar como app

- **Android (Chrome):** menu ⋮ → **Instalar app** (ou "Adicionar à tela inicial").
- **iPhone (Safari):** botão Compartilhar → **Adicionar à Tela de Início**. O app instalado no iPhone
  guarda o login separado do Safari, então é preciso entrar com o Google uma vez dentro dele.

O app abre a estante sem internet (o site fica guardado pelo service worker e a lista pelo cache do
Firestore). Buscar, traduzir e salvar mudanças precisam de internet; o que for marcado offline é
enviado quando a conexão voltar. Versões novas são baixadas sozinhas e aparecem ao reabrir o app.

O leitor de código de barras usa o do navegador quando existe (Chrome no Android). No iPhone ele baixa
um leitor de ~1 MB só na primeira vez que a câmera abre. A câmera só funciona em `https` ou `localhost`.

## Comandos

```bash
npm run dev             # site local usando o Firebase de verdade (.env.local)
npm run dev:emulators   # site local com login e banco de mentira (.env.emulators); UI dos emuladores em http://127.0.0.1:4000
npm test                # testes da busca e das regras de status
npm run test:emulators  # testa firestore.rules + login/lista de ponta a ponta nos emuladores
npm run deploy          # build + publica site e regras no Firebase Hosting
npm run build && npm run preview  # testa o build de produção (com service worker) em http://localhost:4173
```

O service worker só existe no build de produção: em `npm run dev` o site não fica offline.

Os comandos com `emulators` precisam de **Java 25 ou mais novo** (exigência do Firebase CLI 16).
Sem Homebrew, instale o Temurin 25 pelo `.pkg` de <https://adoptium.net>.
No modo emulador, o login abre uma tela de teste do Firebase em vez da tela do Google.

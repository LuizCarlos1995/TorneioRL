# Camp Rocket League v2

> Rede social da comunidade de Rocket League: campeonatos, clipes, feed e interações.
> Em construção, por fases. O app atual (`../backend` + `../frontend`) segue funcionando até a v2 alcançar paridade.

## Stack

| Camada                            | Tecnologia                                                               |
| --------------------------------- | ------------------------------------------------------------------------ |
| Monorepo                          | npm workspaces                                                           |
| Frontend (`apps/web`)             | React 18 + Vite + TypeScript, React Router, TanStack Query, Tailwind CSS |
| API (`apps/api`)                  | Node + Express + TypeScript, Zod, Pino, Helmet                           |
| Banco                             | MySQL 8 + Prisma (schema e migrations)                                   |
| Compartilhado (`packages/shared`) | Tipos e schemas Zod usados por web e api; lógica pura de chave/ranking   |
| Qualidade                         | TypeScript estrito, ESLint, Prettier, GitHub Actions                     |

## Estrutura

```text
v2/
├── apps/
│   ├── api/
│   │   ├── prisma/schema.prisma   # modelos do banco (entram fase a fase)
│   │   └── src/
│   │       ├── config/env.ts      # variáveis de ambiente validadas com Zod
│   │       ├── lib/               # logger, prisma, erros, crypto, permissões, auditoria
│   │       ├── middlewares/       # erros, sessão/autenticação, CSRF, rate limit
│   │       ├── modules/<dominio>/ # um módulo por domínio (health, auth, posts, tournaments...)
│   │       ├── app.ts             # monta o Express
│   │       └── server.ts          # sobe o servidor + encerramento gracioso
│   └── web/
│       └── src/
│           ├── lib/api.ts         # cliente HTTP (respostas validadas com os schemas compartilhados)
│           ├── pages/             # páginas por rota
│           └── App.tsx            # rotas
├── packages/shared/src/           # contratos (Zod) compartilhados
└── docker-compose.yml             # MySQL opcional via Docker
```

## Rodando localmente

Pré-requisitos: Node.js 20+ e MySQL 8 (o mesmo do app atual serve, com um banco separado).

```bash
cd v2
npm install

# 1. Banco: crie o banco da v2 (separado do camp_rocket_league do app atual)
#    CREATE DATABASE camp_rl_v2;
# 2. Configure a API
cp apps/api/.env.example apps/api/.env   # ajuste DATABASE_URL
npm run db:generate
npm run db:migrate                        # aplica as migrations no camp_rl_v2

# 3. Suba API (porta 3001) e web (porta 5173) juntas
npm run dev
```

Acesse **http://localhost:5173**. O selo no topo mostra se a API e o banco estão no ar (`GET /api/health`).

> Sem MySQL instalado? Com Docker: `docker compose up -d` e use
> `DATABASE_URL="mysql://camprl:camprl@localhost:3307/camp_rl_v2"`.

## Contas e identidade (Fase 2)

- **Cadastro e login** por e-mail e senha (argon2), com sessão em cookie `httpOnly` (`crl_session`). O banco guarda só o hash do token da sessão.
- **E-mails** (confirmação e recuperação de senha): por enquanto não há servidor de e-mail. Os links aparecem **no log da API** (procure por `E-mail (modo console)`).
- **Proteções:** checagem de origem (CSRF) em toda requisição que altera dados, rate limit no cadastro/login/recuperação, mensagens que não revelam se um e-mail existe.
- **Papéis:** `MEMBER`, `MODERATOR`, `ADMIN`. O primeiro admin é definido pelo terminal; depois disso, os admins promovem outros em **/admin/usuarios**:

  ```bash
  npm run user:role -w @camprl/api -- voce@exemplo.com ADMIN
  ```

- **LGPD:** em **/configuracoes** o usuário baixa seus dados (JSON) e exclui a conta. Termos e privacidade em `/termos` e `/privacidade` (rascunho, revisar antes do beta).
- **Login com Discord (opcional):** fica oculto até configurar.
  1. Crie um app em https://discord.com/developers/applications → **OAuth2**.
  2. Em **Redirects**, adicione `http://localhost:5173/api/auth/discord/callback` (em produção, `<APP_URL>/api/auth/discord/callback`).
  3. Copie **Client ID** e **Client Secret** para `DISCORD_CLIENT_ID` e `DISCORD_CLIENT_SECRET` no `apps/api/.env` e reinicie a API.

## Campeonatos e ranking (Fase 3)

- **Quem cria:** moderadores e administradores (em **/campeonatos/novo**). O criador é o organizador.
- **Formatos:** 1v1, 2v2 e 3v3; melhor de 1, 3, 5 ou 7; de 2 a 64 vagas; eliminação simples.
- **Fluxo:** inscrições → check-in (opcional) → **sortear e iniciar** → partidas → campeão.
  - Em 2v2/3v3 o capitão inscreve o time informando as gamertags dos companheiros (precisam ter conta).
  - Byes vão para os primeiros confrontos, como no app atual.
  - **Resultado:** um time informa o placar da série e o adversário confirma ou contesta. Em disputa, o organizador decide. O organizador também pode corrigir qualquer resultado: as partidas seguintes que dependiam dele são limpas e o ranking é recalculado.
- **Chave para a live:** **/campeonatos/:id/chave** abre a chave em tela cheia, sem menus, atualizando a cada 5 s (use como fonte de navegador no OBS). Só mostra placares confirmados.
- **Ranking por temporada** (**/ranking**): 1 ponto por participar, +1,5 semifinal, +2 final, +3 título (mesma regra do app atual). Cada jogador do time recebe os pontos. Admins criam e ativam temporadas em **/admin/temporadas**; campeonatos criados sem temporada ativa não pontuam.
- **Concorrência:** cada ação trava a linha do campeonato no banco (`SELECT … FOR UPDATE`), então duas pessoas pegando a última vaga ou confirmando ao mesmo tempo não corrompem nada, mesmo com vários processos da API.

### Importar o ranking do app atual ("Temporada 0")

1. Em `apps/api/.env`, defina `LEGACY_DATABASE_URL` apontando para o banco do app atual (`camp_rocket_league`). Ele é só lido.
2. Simule e depois importe:

   ```bash
   npm run legacy:import -w @camprl/api -- --dry-run
   npm run legacy:import -w @camprl/api
   ```

O script é idempotente (rodar de novo substitui a importação, sem duplicar) e confere se o total de jogadores e pontos bate com a origem.

## Feed e vídeos (Fase 4)

- **Feed da comunidade** (**/feed**): posts com texto (até 2000 caracteres) e até 4 imagens **ou** 1 vídeo. Rolagem infinita com paginação por cursor. Cada post tem página própria (**/p/:id**) e aparece no perfil do autor.
- **Vídeos incorporados:** basta colar o link para o player aparecer no post. Aceitos:
  - YouTube (vídeos, Shorts e lives), tocado via `youtube-nocookie.com`;
  - Twitch (clipes e vídeos/VODs);
  - Streamable.

  Medal e Kick ficaram de fora por enquanto, porque não há documentação oficial estável do formato de incorporação. A URL é validada contra uma lista fixa de domínios, e título e miniatura vêm do oEmbed (YouTube e Streamable). O player só carrega depois do clique, dentro de um `iframe` com `sandbox`, então nenhum cookie de terceiro é criado antes disso.

- **Imagens:** JPEG, PNG, WebP ou GIF de até 8 MB. O servidor redimensiona (máx. 1600 px), converte para WebP e **remove os metadados (EXIF/GPS)**. Por enquanto as imagens ficam no disco, na pasta `UPLOAD_DIR` (padrão `apps/api/uploads/`, fora do Git), e são servidas em `/api/media`. A troca por Cloudflare R2 fica isolada em `src/lib/storage.ts`.
- **Posts automáticos de campeonatos:** criar, iniciar e encerrar um campeonato publica no feed. Se o organizador corrigir a final, o post do campeão é reescrito. Se reabrir a final, o post some.
- **Editar e apagar:** o autor edita o texto e apaga o post. Moderadores apagam qualquer post, e a remoção fica registrada na auditoria. Excluir a conta apaga os posts e as imagens.
- **Limites:** 10 posts e 30 uploads a cada 10 minutos por usuário.
- **CSP:** o build de produção injeta uma Content-Security-Policy que só permite iframes dos provedores de vídeo aceitos.

## Interações (Fase 5)

- **Assuntos com cara de Rocket League:** todo post tem um assunto (Geral, Lance, Procurando time, Dica, Setup e carros). O feed filtra por assunto e o filtro fica na URL (ex.: `/feed?assunto=LFG` lista quem está procurando time).
- **Curtidas** (🔥): uma por pessoa por post. O contador é atualizado na mesma transação da curtida.
- **Comentários** com respostas de 1 nível: responder a uma resposta continua no mesmo fio.
  - Apagam o comentário: quem escreveu, o dono do post e a moderação. Quando é a moderação, fica registrado na auditoria.
  - Um comentário apagado que já tem respostas aparece como "Comentário removido", para a conversa continuar fazendo sentido.
- **Seguir:** o perfil mostra posts, seguidores e quem a pessoa segue (`/u/:gamertag/seguidores` e `/seguindo`), e um selo "Segue você" quando for o caso. A aba **Seguindo** do feed mostra só os posts de quem você segue e os seus.
- **Quem seguir:** as sugestões priorizam quem tem o mesmo rank ou um rank vizinho, joga na mesma plataforma ou região, e amigos em comum.
- **Menções:** escrever `@gamertag` num post ou comentário cria um link para o perfil e avisa a pessoa, até 10 pessoas por texto. Numa edição, só quem foi mencionado agora é avisado.
- **Notificações** (sininho no topo, atualizado a cada 30 s): curtidas, comentários, respostas, novos seguidores e menções.
  - Ninguém é notificado das próprias ações.
  - Curtir e descurtir várias vezes não acumula avisos.
  - Conteúdo apagado some das notificações.
  - Abrir `/notificacoes` marca tudo como lido, e o link leva direto ao comentário, que aparece destacado.
- **Concorrência:** curtidas e comentários travam a linha do post (`SELECT … FOR UPDATE`), então ações simultâneas não perdem contagem nem dão deadlock.
- **Limites:** 120 curtidas, 30 comentários e 60 ações de seguir a cada 10 minutos por usuário.
- **LGPD:** a exportação de dados inclui posts, comentários, curtidas e quem você segue. Ao excluir a conta, curtidas, comentários e vínculos de seguir somem, e os contadores dos posts afetados são recalculados.

## Scripts (na pasta `v2/`)

| Script                                                | O que faz                                    |
| ----------------------------------------------------- | -------------------------------------------- |
| `npm run dev`                                         | API + web em modo desenvolvimento            |
| `npm run build`                                       | Build de produção de todos os pacotes        |
| `npm run typecheck`                                   | Checagem de tipos em todos os pacotes        |
| `npm run lint`                                        | ESLint                                       |
| `npm run format` / `format:check`                     | Prettier                                     |
| `npm run db:generate`                                 | Gera o Prisma Client                         |
| `npm run db:migrate`                                  | Cria/aplica migrations em desenvolvimento    |
| `npm run user:role -w @camprl/api -- <email> <PAPEL>` | Define o papel de um usuário                 |
| `npm run legacy:import -w @camprl/api`                | Importa o ranking do app atual (Temporada 0) |

O CI (`.github/workflows/v2-ci.yml`) roda formatação, lint, tipos e build em todo PR que altera `v2/`.

## Roteiro

| Fase                | Entrega                                                                      | Status                                          |
| ------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------- |
| 1. Fundação         | Monorepo, TS, lint, CI, Prisma, health check                                 | ✅ local (deploy na nuvem adiado)               |
| 2. Identidade       | Cadastro/login (e-mail + Discord), perfis, papéis, LGPD                      | ✅ local (e-mail real e avatar no R2 pendentes) |
| 3. Campeonatos v2   | Múltiplos torneios, times 1v1/2v2/3v3, temporadas, migração do ranking atual | ✅ local                                        |
| 4. Feed e embeds    | Posts com imagens e vídeos (YouTube/Twitch/Streamable), posts de campeonatos | ✅ local (imagens no R2 pendentes)              |
| 5. Interações       | Curtidas, comentários, seguir, menções, notificações, "quem seguir"          | ✅ local                                        |
| 6. Moderação e beta | Denúncias, rate limit, auditoria, segurança                                  | ⏳                                              |
| 7. Evolução         | Upload de clipes, tempo real, busca, app móvel                               | ⏳                                              |

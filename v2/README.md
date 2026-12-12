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

## Moderação e segurança (Fase 6)

- **Denúncias:** posts, comentários e perfis têm "Denunciar" com motivos pensados para a comunidade de RL (spam, ofensa, ódio, conteúdo sexual, golpe/venda de conta, trapaça/boosting e outro). "Outro" exige uma explicação.
  - A pessoa denunciada não sabe quem denunciou, e a fila de moderação também não mostra.
  - Ninguém denuncia o próprio conteúdo nem repete uma denúncia ainda aberta. Limite de 20 denúncias por hora.
- **Esconder automaticamente:** com 3 denúncias de pessoas diferentes, o conteúdo sai do ar até a moderação decidir.
- **Fila de moderação** (`/moderacao`, moderador ou admin; o menu mostra quantas estão pendentes): denúncias agrupadas por conteúdo, com motivos, trechos escritos e o histórico das resolvidas.
  - **Manter:** arquiva as denúncias e devolve o conteúdo ao ar se ele tinha sido escondido.
  - **Remover:** apaga o post ou comentário.
  - Em ambos os casos, o autor e quem denunciou recebem um aviso da "Moderação do Camp RL".
  - Moderador não decide sobre o próprio conteúdo.
- **Sanções** (pela fila, pelo menu ⋯ do perfil ou por Admin → Usuários):
  - **Suspender** por 1, 3, 7 ou 30 dias. A conta fica só leitura: não posta, comenta, curte, segue, edita o perfil nem cria/entra em campeonatos. Ainda pode ler e denunciar, e vê um aviso com a data e o motivo.
  - **Banir** (só admin): encerra todas as sessões na hora, impede o login e tira posts e perfil do ar.
  - **Reativar** desfaz a suspensão; desfazer um banimento é só para admin.
  - Ninguém aplica sanção em si mesmo nem em alguém com papel igual ou maior.
- **Bloquear** (menu ⋯ do perfil, lista em Configurações): desfaz o seguir nos dois sentidos e esconde, também nos dois sentidos, posts, comentários, menções, notificações e sugestões. Quem foi bloqueado não consegue seguir, comentar nem curtir, e não é avisado do bloqueio.
- **Anti-spam:**
  - Até 5 links por post e 3 por comentário. Contas com menos de 24 h podem usar só 1.
  - Repetir o mesmo post em 10 minutos ou o mesmo comentário em 2 minutos é recusado.
  - Somam-se aos limites por usuário das fases anteriores (posts, curtidas, comentários, login).
- **Auditoria** (`/admin/auditoria`, só admin): registro somente leitura de remoções, denúncias resolvidas, conteúdo escondido automaticamente, sanções, mudanças de papel, campeonatos e temporadas, com quem agiu e o motivo.
- **Backups:** `npm run db:backup -w @camprl/api` gera `backups/camp_rl_v2-AAAAMMDD-HHMM.sql.gz` (horário UTC) com `mysqldump --single-transaction` e mantém os 14 mais recentes (`BACKUP_DIR`, `BACKUP_KEEP` e `MYSQLDUMP_PATH` no `.env`). A senha vai por variável de ambiente, não pela linha de comando.
  - Para agendar todo dia às 4h no Windows: `schtasks /Create /SC DAILY /ST 04:00 /TN "CampRL backup" /TR "cmd /c cd /d <pasta>\v2 && npm run db:backup -w @camprl/api"`.
  - Para restaurar: descompacte o `.sql.gz` (7-Zip, ou `gzip -d` no Git Bash) e rode `mysql -u root -p camp_rl_v2 < arquivo.sql`.
- **Revisão de segurança:**
  - Sessão em cookie httpOnly/SameSite, senhas com argon2, conferência de Origin nas requisições que alteram dados, CSP restrita e iframes de vídeo com sandbox.
  - Entrada validada com Zod, permissões centralizadas em `can()` e checagem de autoria em toda edição ou remoção.
  - Rate limit em login, cadastro, posts, comentários, curtidas, seguir, upload e denúncias.
  - Monitoramento de erros (Sentry) fica para quando houver deploy, porque depende de criar uma conta.

## Produção no PC

A v2 roda no mesmo PC do app atual, como serviço do Windows (`LM-CampRL-V2`), atrás do Caddy em `http://campRL.com.br`. O app antigo fica em `http://antigo.camprl.com.br` como reserva. O passo a passo completo está em [`DEPLOY_WINDOWS.md`](../DEPLOY_WINDOWS.md#v2-em-produção-rede-social).

- **Configuração separada:** `apps/api/.env.production` (modelo em `.env.production.example`).
  - Banco `camp_rl_prod`.
  - Imagens e backups em `C:\CampRL\`.
  - O banco `camp_rl_v2` continua sendo só de testes.
- **Comandos com a configuração de produção:** `.\scripts\windows\v2-prod.ps1 <comando>`. Ex.: `user:role`, `legacy:import`, `db:backup`.
- **Atualizar:** `.\scripts\windows\update-v2.ps1` (como Administrador). Ele roda `git pull`, `npm ci`, build e migrations e reinicia o serviço.
- **Backup diário:** `.\scripts\windows\schedule-v2-backup.ps1`.
- **E-mail:** com `SMTP_*` preenchido (Gmail com senha de app), confirmação e recuperação de senha chegam por e-mail. Sem isso, os links continuam no log. Uma falha de envio só gera log e não impede o cadastro.
- **Cookie de sessão:** só ganha a flag `Secure` quando `APP_URL` é `https://`, para o login funcionar em `http://` na rede local.
- **Amigos pela internet, de graça:** o `scripts\windows\enable-funnel.ps1` publica o site com o **Tailscale Funnel** em `https://<pc>.<tailnet>.ts.net`, com HTTPS e sem abrir portas no roteador. Veja o [passo a passo](../DEPLOY_WINDOWS.md#acesso-pelos-amigos-tailscale-funnel).
- **Cadastro só por convite** (`REGISTRATION_MODE=invite`, padrão em produção; em desenvolvimento o padrão é `open`).
  - O admin gera links em **/admin/convites**, escolhendo número de usos (1 a 50) e validade (1, 7 ou 30 dias, ou sem validade). Na mesma tela vê quem entrou com cada convite e pode revogar.
  - O primeiro convite (para a sua própria conta) sai pelo terminal: `npm run invite:create -w @camprl/api`.
  - O convite é gasto na mesma transação do cadastro, com trava, então não passa do limite de usos. Sem convite válido, o cadastro nem revela se o e-mail já existe.
  - Contas novas pelo Discord também precisam do convite: abra o link do convite e use "Entrar com Discord" por ali.
- **API só local:** `HOST=127.0.0.1`. O limite de erros de senha conta por IP + e-mail, porque pelo túnel todos chegam com o mesmo IP.

## Scripts (na pasta `v2/`)

| Script                                                  | O que faz                                       |
| ------------------------------------------------------- | ----------------------------------------------- |
| `npm run dev`                                           | API + web em modo desenvolvimento               |
| `npm run build`                                         | Build de produção de todos os pacotes           |
| `npm run typecheck`                                     | Checagem de tipos em todos os pacotes           |
| `npm run lint`                                          | ESLint                                          |
| `npm run format` / `format:check`                       | Prettier                                        |
| `npm run db:generate`                                   | Gera o Prisma Client                            |
| `npm run db:migrate`                                    | Cria/aplica migrations em desenvolvimento       |
| `npm run user:role -w @camprl/api -- <email> <PAPEL>`   | Define o papel de um usuário                    |
| `npm run legacy:import -w @camprl/api`                  | Importa o ranking do app atual (Temporada 0)    |
| `npm run invite:create -w @camprl/api -- [usos] [dias]` | Cria um convite de cadastro (o primeiro acesso) |
| `npm run db:backup -w @camprl/api`                      | Backup do banco (.sql.gz, guarda os 14 últimos) |

O CI (`.github/workflows/v2-ci.yml`) roda formatação, lint, tipos e build em todo PR que altera `v2/`.

## Roteiro

| Fase                | Entrega                                                                      | Status                                              |
| ------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------- |
| 1. Fundação         | Monorepo, TS, lint, CI, Prisma, health check                                 | ✅ local (deploy na nuvem adiado)                   |
| 2. Identidade       | Cadastro/login (e-mail + Discord), perfis, papéis, LGPD                      | ✅ local (e-mail real e avatar no R2 pendentes)     |
| 3. Campeonatos v2   | Múltiplos torneios, times 1v1/2v2/3v3, temporadas, migração do ranking atual | ✅ local                                            |
| 4. Feed e embeds    | Posts com imagens e vídeos (YouTube/Twitch/Streamable), posts de campeonatos | ✅ local (imagens no R2 pendentes)                  |
| 5. Interações       | Curtidas, comentários, seguir, menções, notificações, "quem seguir"          | ✅ local                                            |
| 6. Moderação e beta | Denúncias, fila, suspensão/banimento, bloqueio, anti-spam, auditoria, backup | ✅ local (Sentry e beta público dependem do deploy) |
| 7. Evolução         | Upload de clipes, tempo real, busca, app móvel                               | ⏳                                                  |

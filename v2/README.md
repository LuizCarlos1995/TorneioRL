# Camp Rocket League v2

> Rede social da comunidade de Rocket League: campeonatos, clipes, feed e interações.
> Em construção, por fases. O app atual (`../backend` + `../frontend`) segue funcionando até a v2 alcançar paridade.

## Stack

| Camada                            | Tecnologia                                                                      |
| --------------------------------- | ------------------------------------------------------------------------------- |
| Monorepo                          | npm workspaces                                                                  |
| Frontend (`apps/web`)             | React 18 + Vite + TypeScript, React Router, TanStack Query, Tailwind CSS        |
| API (`apps/api`)                  | Node + Express + TypeScript, Zod, Pino, Helmet                                  |
| Banco                             | MySQL 8 + Prisma (schema e migrations)                                          |
| Compartilhado (`packages/shared`) | Tipos e schemas Zod usados por web e api; lógica pura de chave/ranking (Fase 3) |
| Qualidade                         | TypeScript estrito, ESLint, Prettier, GitHub Actions                            |

## Estrutura

```text
v2/
├── apps/
│   ├── api/
│   │   ├── prisma/schema.prisma   # modelos do banco (entram fase a fase)
│   │   └── src/
│   │       ├── config/env.ts      # variáveis de ambiente validadas com Zod
│   │       ├── lib/               # logger, prisma, erros
│   │       ├── middlewares/       # tratamento de erros, 404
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

## Scripts (na pasta `v2/`)

| Script                            | O que faz                                 |
| --------------------------------- | ----------------------------------------- |
| `npm run dev`                     | API + web em modo desenvolvimento         |
| `npm run build`                   | Build de produção de todos os pacotes     |
| `npm run typecheck`               | Checagem de tipos em todos os pacotes     |
| `npm run lint`                    | ESLint                                    |
| `npm run format` / `format:check` | Prettier                                  |
| `npm run db:generate`             | Gera o Prisma Client                      |
| `npm run db:migrate`              | Cria/aplica migrations em desenvolvimento |

O CI (`.github/workflows/v2-ci.yml`) roda formatação, lint, tipos e build em todo PR que altera `v2/`.

## Roteiro

| Fase                | Entrega                                                                      | Status                            |
| ------------------- | ---------------------------------------------------------------------------- | --------------------------------- |
| 1. Fundação         | Monorepo, TS, lint, CI, Prisma, health check                                 | ✅ local (deploy na nuvem adiado) |
| 2. Identidade       | Cadastro/login (e-mail + Discord), perfis, papéis, LGPD                      | ⏳                                |
| 3. Campeonatos v2   | Múltiplos torneios, times 1v1/2v2/3v3, temporadas, migração do ranking atual | ⏳                                |
| 4. Feed e embeds    | Posts com imagens e vídeos (YouTube/Twitch/Kick/Medal)                       | ⏳                                |
| 5. Interações       | Curtidas, comentários, seguir, notificações                                  | ⏳                                |
| 6. Moderação e beta | Denúncias, rate limit, auditoria, segurança                                  | ⏳                                |
| 7. Evolução         | Upload de clipes, tempo real, busca, app móvel                               | ⏳                                |

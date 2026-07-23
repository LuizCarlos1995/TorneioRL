# Plano de Evolução — Camp Rocket League

## Contexto

O app atual (`index.html`) é um arquivo único (~1400 linhas) com HTML, CSS e JavaScript embutidos, usado para gerenciar chaves de torneio de Rocket League no canal do YouTube. Ele funciona bem para uso imediato, mas tem limitações que impedem sua evolução:

- **Sem persistência real do torneio em andamento**: nomes, chaves e placares vivem só no objeto `state` em memória — um refresh da página apaga tudo. Só o ranking acumulado é salvo, e apenas via `localStorage` (linhas 679, 718-735), preso a um navegador/máquina específica.
- **Sem histórico de torneios**: não há como consultar campeonatos anteriores, só o ranking cumulativo.
- **Lógica de negócio acoplada ao DOM**: funções como `deriveBracket()` (linha 1027) e o cálculo de pontuação (`buildTournamentAward`, linha 892) estão misturadas com manipulação de DOM no mesmo IIFE — difícil de testar, reutilizar ou expor como serviço.
- **Sem build/módulos/testes**: tudo em um `<script>` inline, sem separação de responsabilidades.
- **Sem backend/API**: impossível integrar com outras ferramentas (overlay de OBS, painel externo) ou rodar como serviço.

O objetivo é evoluir para uma arquitetura com Frontend e Backend separados, persistência real em banco de dados, e capacidade futura de rodar como serviço Windows local — **sem quebrar o que já funciona**, em etapas incrementais e testáveis.

## Decisões já definidas com o usuário

- **Backend**: Node.js + Express (mesmo ecossistema do frontend atual; facilita rodar como Windows Service depois).
- **Banco de dados**: MySQL (atualizado na Fase 3 — o usuário já tem MySQL Server e Workbench instalados e tem mais afinidade com a ferramenta do que com PostgreSQL, escolha original).
- **Prioridade da primeira fase**: reorganizar o código (separar HTML/CSS/JS em arquivos) **sem mudar comportamento** — risco baixo, base para tudo que vem depois.

## Arquitetura alvo

- **Frontend**: HTML/CSS/JS estático (mantém vanilla JS por enquanto, sem framework — não há necessidade real disso ainda), organizado em módulos ES, servido como arquivos estáticos.
- **Backend**: API REST em Express, dona da persistência e das regras de negócio (geração de chaves, cálculo de ranking). O frontend passa a ser um cliente fino que consome a API.
- **Banco**: MySQL, com tabelas para torneios, jogadores, partidas/chaves e ranking.
- **Empacotamento futuro**: o mesmo processo Express serve a API e os arquivos estáticos do frontend, o que simplifica rodá-lo como Windows Service (um único processo/porta).

## Estrutura de pastas proposta

```
camp-rocket-league/
  backend/
    src/
      server.js
      routes/
        tournaments.js
        ranking.js
      services/
        bracket.js        # lógica pura portada de deriveBracket()
        ranking.js         # lógica pura portada de buildTournamentAward()
      db/
        pool.js
        migrations/
    package.json
  frontend/
    public/
      index.html
      styles/
        main.css
      scripts/
        app.js            # bootstrap / wiring de eventos
        bracket.js         # lógica de chave (client-side, fase 1)
        ranking.js
        api.js              # camada de chamadas fetch (a partir da fase 2)
    package.json
  docs/
```

## Roadmap (etapas incrementais)

### Fase 1 — Reorganizar o frontend (sem mudar comportamento) ✅ Concluída
Extraído o CSS para `frontend/public/styles/main.css` e o JS para módulos ES em `frontend/public/scripts/` (`bracket.js` = lógica pura de chaves, `ranking.js` = cálculo/persistência de ranking, `app.js` = estado + wiring de eventos + renderização DOM). `localStorage` mantido exatamente como estava. Testado manualmente pelo usuário no navegador — comportamento idêntico ao arquivo único original.

### Fase 2 — Backend esqueleto + contrato de API (ainda sem banco) ✅ Concluída

Implementado e validado pelo usuário: `backend/` com Express, serviços de negócio portados (`bracket.js`, `ranking.js`, `tournament.js`, `awarding.js`), repositórios em arquivo JSON (`backend/data/tournament.json` e `ranking.json`), rotas REST, servidor único servindo API + frontend estático. Frontend (`app.js`) consumindo a API via `scripts/api.js`, com debounce de 300ms em edição de nome/placar. Um endpoint a mais do que o previsto inicialmente foi necessário: `PUT /api/tournament/players/:index`, para editar o nome de um jogador individual (não estava no contrato original, mas é essencial para a grade de jogadores).

**Objetivo original**: provar a divisão frontend/backend com um contrato de API real, sem ainda comprometer com PostgreSQL. Reaproveitar ao máximo o que já foi extraído na Fase 1.

**Reaproveitamento de código**: `frontend/public/scripts/bracket.js` (linhas inteiras: `deriveBracket`, `autoWinnerIndex`, `safePickedIndex`, `roundLabel`) não tem nenhuma dependência de DOM — vai para `backend/src/services/bracket.js` praticamente copiado. De `frontend/public/scripts/ranking.js`, as funções de cálculo (`buildTournamentAward`, `applyTournamentAward`, `formatPoints`, `collectParticipantsMap`, `collectRoundKeysByPlayersCount`) também migram como estão para `backend/src/services/ranking.js`; só as funções de persistência (`loadRankingState`/`saveRankingState`, hoje via `localStorage`) são trocadas por leitura/escrita em arquivo no backend.

**Armazenamento (ainda sem banco)**: usar arquivos JSON em `backend/data/` (`tournament.json`, `ranking.json`) atrás de um pequeno repositório (`backend/src/repositories/tournamentRepository.js`, `rankingRepository.js`) com funções `get*/save*`. Isso já resolve, hoje, o maior problema da versão atual (torneio em andamento se perde ao dar refresh) — e na Fase 3 troca-se só a implementação desses repositórios por Postgres, sem mexer em rotas/serviços.

**Um único processo/porta**: o Express do backend também serve os arquivos estáticos de `frontend/public/` (via `express.static`). Isso elimina CORS em desenvolvimento e já deixa o app no formato de processo único que a Fase 5 (Windows Service) precisa.

**Contrato de API** (espelha 1:1 as operações que hoje vivem em `app.js`):
- `GET /api/tournament` → `{ state, bracket }` (estado bruto + chave já derivada com `deriveBracket`)
- `PUT /api/tournament` → atualiza `tournamentName` (equivalente a `renderHeader`/input de nome)
- `POST /api/tournament/players-count` → `{ playersCount }` (equivalente a `setPlayersCount`)
- `POST /api/tournament/shuffle` → sorteia jogadores (equivalente a `shufflePlayers`, valida nomes preenchidos)
- `POST /api/tournament/winner` → `{ roundIndex, matchIndex, winnerSlot }` (equivalente a `setWinner`, já dispara `maybeAwardRanking` no servidor quando define o campeão)
- `POST /api/tournament/score` → `{ roundIndex, matchIndex, slot, value }` (equivalente a `setScore`)
- `POST /api/tournament/reset` → reseta torneio (equivalente a `resetAll`)
- `GET /api/ranking` → ranking ordenado
- `POST /api/ranking/reset` → zera ranking

**Frontend**: `app.js` deixa de mutar um `state` local — cada ação chama a API (novo `frontend/public/scripts/api.js` com wrappers `fetch`) e re-renderiza a partir da resposta. `bracket.js` no frontend fica reduzido só ao que é puramente de exibição (`BYE`, `displayName`); o resto do cálculo já vem pronto do backend.

**Por quê nessa ordem**: valida a divisão frontend/backend e o formato dos dados antes de desenhar o schema definitivo do banco, reduzindo retrabalho na Fase 3.

### Fase 3 — Persistência com MySQL

**Objetivo**: trocar o armazenamento em arquivo JSON (Fase 2) por MySQL, mantendo rotas e serviços inalterados — só a implementação dos repositórios muda.

**Dependências novas no backend**: `mysql2` (driver com Promises) e `dotenv` (variáveis de ambiente).

**Configuração**: `backend/.env` (não versionado) com `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` (padrão `camp_rocket_league`); `backend/.env.example` documentando as chaves. `backend/src/db/pool.js` cria o pool de conexões mysql2 a partir dessas variáveis.

**Schema** (`backend/src/db/migrations/001_init.sql`, aplicável tanto pelo runner Node quanto direto no Workbench):
- `tournaments`: id, session_id (equivalente ao `tournamentId` de hoje), tournament_name, players_count, bracket_size, rounds_count, last_awarded_session_id, created_at, updated_at — uma linha representa o torneio "atual" (a Fase 4 evolui isso para múltiplas linhas de histórico)
- `tournament_players`: id, tournament_id (FK), slot_index, name
- `tournament_matches`: id, tournament_id (FK), round_index, match_index, winner_slot, score_p1, score_p2
- `ranking_players`: id, name_key (UNIQUE), display_name, points, tournaments_count

**Migration runner**: script `backend/src/db/migrate.js` que lê os `.sql` de `backend/src/db/migrations/`, controla o que já rodou numa tabela `schema_migrations`, e aplica os pendentes (roda automaticamente ao subir o servidor, ou via `npm run migrate`). Como é só um arquivo por enquanto, também pode ser rodado manualmente no Workbench sem duplicar esforço — atende ao pedido de manter compatibilidade com a ferramenta que o usuário já usa.

**Troca dos repositórios (mesma interface, nova implementação)**: `backend/src/repositories/tournamentRepository.js` e `rankingRepository.js` (hoje baseados em arquivo JSON) passam a falar com o MySQL via `pool.js`, mantendo exatamente as mesmas funções exportadas (`getTournament/saveTournament`, `getRanking/saveRanking/resetRanking`) — rotas (`backend/src/routes/`) e serviços (`backend/src/services/tournament.js`, `awarding.js`) não mudam. Estratégia de save do torneio: substituir tudo numa transação (delete + insert de `tournament_players`/`tournament_matches` do torneio atual) — o volume é pequeno (até 64 jogadores, poucas dezenas de partidas), então essa abordagem simples evita lógica de diff desnecessária.

**Migração do ranking real (dados fornecidos pelo usuário)**: o ranking real que existia no `localStorage` do navegador antes da Fase 2 (18 jogadores, com pontos e nº de torneios) foi fornecido pelo usuário durante o planejamento. Esse JSON será salvo em `backend/data/legacy-ranking-import.json` e um script único `backend/src/db/importLegacyRanking.js` vai ler esse arquivo e inserir/atualizar as linhas correspondentes em `ranking_players`. **Importante**: os dados de teste acumulados em `backend/data/ranking.json` durante os testes da Fase 2 (nomes fictícios usados para validar o fluxo) **não** serão migrados — o script importa exclusivamente o `legacy-ranking-import.json`.

**Por quê nessa ordem**: só vale desenhar o schema definitivo depois que o contrato de API (Fase 2) já provou que faz sentido — evita retrabalho de schema.

### Fase 4 — Histórico de torneios
Passar a guardar cada torneio finalizado como registro histórico (não só o ranking cumulativo), com endpoints para listar/consultar torneios passados. **Por quê depois do banco**: depende da persistência estruturada da fase 3.

### Fase 5 — Empacotar como Windows Service
Usar `node-windows` (ou NSSM) para instalar o servidor Express como serviço Windows, com o mesmo processo servindo API + frontend estático, iniciando junto com o Windows. **Por quê por último**: só faz sentido empacotar quando o sistema já está estável e completo.

## Verificação

- **Fase 1** (concluída): abrir o app no navegador antes e depois da extração; conferir que sorteio, avanço de chaves, placares e ranking continuam idênticos (checklist manual do fluxo completo de um torneio pequeno). ✅ Validado pelo usuário.
- **Fase 2** (concluída): rodar `node backend/src/server.js` e acessar `http://localhost:<porta>` (serve frontend + API no mesmo processo); testar cada endpoint isoladamente e repetir o checklist manual da Fase 1 pela UI, agora consumindo a API; reiniciar o servidor no meio de um torneio e confirmar que o estado persiste (arquivo JSON). ✅ Validado pelo usuário.
- **Fase 3**: rodar a migration (`npm run migrate` ou o `.sql` direto no Workbench); rodar o script de importação do ranking legado e conferir no Workbench que os 18 jogadores aparecem em `ranking_players` com pontos/torneios corretos; repetir o checklist funcional da Fase 2, agora com MySQL; reiniciar o processo do backend e confirmar que os dados continuam no banco.
- **Fase 4/5**: testes manuais de fluxo completo + confirmar que o serviço Windows inicia sozinho após reboot.

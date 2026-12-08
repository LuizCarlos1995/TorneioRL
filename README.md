# 🏆 Camp Rocket League

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Node](https://img.shields.io/badge/node-%3E%3D18-339933?logo=node.js&logoColor=white)
![Status](https://img.shields.io/badge/status-ativo-success)

> Gerador de chaves de torneio de Rocket League com ranking persistente, feito para interagir com a comunidade em lives no YouTube.

> 🖼️ *Screenshot / GIF da aplicação em uso — em breve.*

> 🚀 **Em evolução:** a próxima versão — uma rede social da comunidade de Rocket League (campeonatos, clipes, feed e interações) — está sendo construída em [`v2/`](./v2/README.md). Este app continua funcionando normalmente até a v2 alcançar paridade.

## Índice

- [Sobre o projeto](#sobre-o-projeto)
- [Funcionalidades](#funcionalidades)
- [Arquitetura & Tecnologias](#arquitetura--tecnologias)
- [Guia de instalação (Quickstart)](#guia-de-instalação-quickstart)
- [Variáveis de ambiente](#variáveis-de-ambiente)
- [Testes e qualidade](#testes-e-qualidade)
- [Estrutura de pastas](#estrutura-de-pastas)
- [Deploy como serviço Windows](#deploy-como-serviço-windows)
- [Contribuição & boas práticas](#contribuição--boas-práticas)
- [Licença e autor](#licença-e-autor)

## Sobre o projeto

Durante campeonatos de Rocket League ao vivo, montar e atualizar chaves manualmente (papel, planilha, slides) é lento e tira o foco da interação com o chat. O **Camp Rocket League** resolve isso: gera a chave eliminatória automaticamente a partir da lista de jogadores, permite sortear os confrontos, avançar vencedores com um clique e mantém um **ranking acumulado** entre torneios — tudo persistido em banco de dados, rodando como um serviço local sempre disponível.

## Funcionalidades

- 🧮 **Geração automática de chaves eliminatórias**, com tratamento de *byes* para qualquer quantidade de jogadores (2 a 64).
- 🎲 **Sorteio aleatório dos confrontos** (usando gerador criptograficamente seguro).
- ✅ **Avanço de vencedores com um clique**, com campo de placar por partida.
- 📊 **Ranking acumulado entre torneios** (pontos por participação, semifinal, final e campeão).
- 💾 **Persistência real em MySQL** — o torneio em andamento e o histórico de ranking sobrevivem a reinícios.
- 🖥️ **Roda como serviço do Windows** (backend + proxy reverso), sem depender de terminal aberto.

## Arquitetura & Tecnologias

O frontend e o backend são servidos pelo mesmo processo Express (sem CORS, sem duas portas para gerenciar), com o banco de dados desacoplado atrás de um repositório — trocável sem alterar rotas ou regras de negócio.

| Categoria      | Tecnologia            | Motivo da escolha                                                                 |
| -------------- | ---------------------- | ----------------------------------------------------------------------------------- |
| Frontend       | HTML5 + CSS3           | Interface leve, sem necessidade de build step para uma aplicação de página única.   |
| Frontend       | JavaScript (ES Modules)| Vanilla JS modularizado — sem framework, escopo não justifica a complexidade extra. |
| Backend        | Node.js + Express      | Mesmo ecossistema do frontend; simples de empacotar como serviço.                   |
| Banco de dados | MySQL (`mysql2`)       | Já disponível na máquina de destino (Server + Workbench), afinidade do mantenedor.  |
| Infra / Deploy | NSSM                   | Executa o processo Node como serviço nativo do Windows, com auto-restart.           |
| Infra / Deploy | Caddy                  | Proxy reverso com domínio local amigável, sem necessidade de configurar TLS manual. |

## Guia de instalação (Quickstart)

### Pré-requisitos

- [Node.js](https://nodejs.org/) 18 ou superior
- [MySQL Server](https://dev.mysql.com/downloads/mysql/) 8+ em execução localmente

### 1. Clonar o repositório

```bash
git clone https://github.com/LuizCarlos1995/TorneioRL.git
cd TorneioRL
```

### 2. Configurar variáveis de ambiente

```bash
cd backend
cp .env.example .env
```

Edite `.env` com as credenciais do seu MySQL local (veja a [tabela de variáveis](#variáveis-de-ambiente)).

### 3. Criar o banco de dados

```sql
CREATE DATABASE IF NOT EXISTS camp_rocket_league;
```

### 4. Instalar dependências

```bash
npm install
```

### 5. Rodar as migrations

```bash
npm run migrate
```

> As migrations também rodam automaticamente toda vez que o servidor sobe (`npm start`).

### 6. Iniciar a aplicação

```bash
npm start
```

A aplicação sobe em **http://localhost:3000** — frontend e API no mesmo endereço.

## Variáveis de ambiente

Definidas em `backend/.env` (veja `backend/.env.example` como referência):

| Variável      | Descrição                                         | Exemplo               |
| ------------- | -------------------------------------------------- | ---------------------- |
| `DB_HOST`     | Host do servidor MySQL                              | `localhost`             |
| `DB_PORT`     | Porta do MySQL                                      | `3306`                  |
| `DB_USER`     | Usuário do MySQL                                    | `root`                  |
| `DB_PASSWORD` | Senha do usuário do MySQL                           | `sua_senha`              |
| `DB_NAME`     | Nome do banco de dados da aplicação                 | `camp_rocket_league`     |
| `PORT`        | Porta em que o servidor Express escuta              | `3000`                  |

## Testes e qualidade

O projeto ainda **não possui suíte de testes automatizados** — item conhecido no roadmap de evolução. A validação até aqui é feita via checklist funcional manual a cada mudança (fluxo completo de um torneio: cadastro de jogadores, sorteio, avanço de chave, placar, campeão e ranking), documentado ao longo do histórico de desenvolvimento do projeto.

## Estrutura de pastas

```text
Camp Rocket League/
├── backend/
│   ├── src/
│   │   ├── server.js          # bootstrap do Express (API + estáticos)
│   │   ├── routes/            # endpoints REST (tournaments, ranking)
│   │   ├── services/          # regras de negócio puras (chave, ranking, premiação)
│   │   ├── repositories/      # acesso a dados (MySQL), interface estável
│   │   └── db/                # pool de conexão, migrations e runner
│   ├── data/                  # dados semente (import do ranking legado)
│   └── .env.example
├── frontend/
│   └── public/
│       ├── index.html
│       ├── styles/             # CSS
│       └── scripts/            # app.js, api.js e helpers de exibição
├── scripts/windows/            # instalação do serviço de proxy (Caddy)
├── Caddyfile                   # configuração do proxy reverso
└── DEPLOY_WINDOWS.md           # guia de deploy como serviço Windows
```

## Deploy como serviço Windows

Para rodar em segundo plano (sem terminal aberto), com domínio local via Caddy e auto-restart via NSSM, siga o guia dedicado: **[DEPLOY_WINDOWS.md](./DEPLOY_WINDOWS.md)**.

## Contribuição & boas práticas

Projeto pessoal, aberto a sugestões e contribuições:

1. Crie uma branch a partir de `main`: `feat/nome-da-feature` ou `fix/nome-do-bug`.
2. Siga [Conventional Commits](https://www.conventionalcommits.org/) nas mensagens (`feat:`, `fix:`, `docs:`, `refactor:` etc.).
3. Abra um Pull Request descrevendo o que mudou e por quê.

## Licença e autor

Distribuído sob a licença [MIT](./LICENSE).

Desenvolvido por **Luiz Carlos** — [GitHub](https://github.com/LuizCarlos1995)

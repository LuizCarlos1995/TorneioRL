# Deploy no Windows (Local) - Camp Rocket League

Este guia cobre a configuração completa da aplicação Camp Rocket League para rodar como serviços nativos em segundo plano no Windows (sem precisar manter terminais abertos), utilizando um domínio local customizado.

Aqui **frontend e backend são um único processo Express** (escolha feita justamente para simplificar este deploy) — então só existem dois serviços Windows no total: o próprio Express, e o Caddy fazendo proxy reverso para expor a aplicação num domínio amigável.

> **Novidade: v2 (rede social).** A v2 agora é o site de `http://campRL.com.br`. O app antigo continua disponível em `http://antigo.camprl.com.br`, como reserva. A instalação da v2 está na seção [v2 em produção](#v2-em-produção-rede-social). As seções 1 a 6 descrevem o app antigo.

## 1) Pré-requisitos (uma única vez)

- **Node.js**: versão LTS instalada.
- **MySQL Server**: já instalado e rodando (o Camp Rocket League depende dele).
- **NSSM (Non-Sucking Service Manager)**: instalado em `C:\tools\nssm\win64\nssm.exe`.
- **Caddy**: instalado em `C:\tools\caddy\caddy.exe`.
- Backend já configurado e testado localmente (`backend/.env` preenchido, `npm install` rodado, migrations aplicadas) — siga o [Guia de instalação do README](./README.md#guia-de-instalação-quickstart) e confirme que `npm start` abre a aplicação em `http://localhost:3000`.

---

## 2) Configuração do domínio local (`hosts`)

Para acessar a aplicação via URL customizada em vez de `localhost:3000`:

1. Abra o **Bloco de Notas como Administrador**.
2. Abra o arquivo: `C:\Windows\System32\drivers\etc\hosts`
3. Adicione a seguinte linha ao final do arquivo e salve:
   ```text
   127.0.0.1    campRL.com.br
   ```

---

## 3) Ajustes de ambiente

### Backend (`backend/.env`)

Nenhuma mudança é necessária além da conexão com o MySQL já configurada na instalação. O `PORT` continua `3000` — é para essa porta que o Caddy vai apontar o proxy.

### Proxy (`Caddyfile`, na raiz do projeto)

Com a v2, o `Caddyfile` do repositório tem dois sites: `http://camprl.com.br` → v2 e `http://antigo.camprl.com.br` → app antigo (porta 3000). Para voltar a servir **só** o app antigo em `campRL.com.br`, use:

```text
http://campRL.com.br {
	encode gzip zstd
	reverse_proxy localhost:3000
}
```

> ⚠️ **Mantenha o `http://` no início.** Sem ele, o Caddy tenta ativar HTTPS automático e pedir um certificado público para `campRL.com.br` — o que falha, porque esse domínio só existe no seu arquivo `hosts`. Com `http://`, o site é servido apenas na porta 80, sem certificado.

Ao editar o `Caddyfile`, valide e formate antes de reiniciar o serviço:

```powershell
C:\tools\caddy\caddy.exe fmt --overwrite Caddyfile
C:\tools\caddy\caddy.exe validate --config Caddyfile
```

No app antigo, o Express já serve o site e a API, então o Caddy só repassa o tráfego. Na v2, o Caddy serve o site e repassa `/api` (veja [v2 em produção](#v2-em-produção-rede-social)).

---

## 4) Instalação dos serviços do Windows

> ⚠️ **IMPORTANTE:** todos os comandos desta seção devem ser executados em uma janela do **PowerShell aberta como Administrador**.

### A) Serviço do Backend (`LM-CampRL-Backend`)

O script usa `AppDirectory` = pasta `backend` (garante que o `dotenv` encontre o `.env` e que o `express.static` continue encontrando `../frontend/public` pelo caminho relativo já usado em `backend/src/config/paths.js`).

**Script:** `backend/scripts/windows/install-backend-service.ps1`

**Execução:**
```powershell
Set-Location "E:\03 - PROJETOS PARA PRATICAR\Camp Rocket League\backend"
.\scripts\windows\install-backend-service.ps1
C:\tools\nssm\win64\nssm.exe start LM-CampRL-Backend
```

### B) Serviço do Proxy (`LM-CampRL-Proxy`)

**Script:** `scripts/windows/install-proxy-service.ps1`

**Execução:**
```powershell
Set-Location "E:\03 - PROJETOS PARA PRATICAR\Camp Rocket League"
.\scripts\windows\install-proxy-service.ps1
C:\tools\nssm\win64\nssm.exe start LM-CampRL-Proxy
```

---

## 5) Links de acesso após a instalação

Com os serviços ativos:

* **Aplicação completa:** `http://campRL.com.br`

---

## 6) Resolução de problemas comuns

### Erro de conflito de porta (erro de `bind` na porta 80 do Caddy)

Se o log do proxy (`logs/proxy-stderr.log`) indicar que a porta 80 já está em uso, o culpado mais provável é o serviço de publicação web nativo do Windows (IIS/W3SVC).

```powershell
# Interrompe o serviço imediatamente
Stop-Service -Name W3SVC -Force

# Configura o serviço para não iniciar automaticamente com o Windows
Set-Service -Name W3SVC -StartupType Manual

# Reinicie o serviço do Proxy
C:\tools\nssm\win64\nssm.exe restart LM-CampRL-Proxy
```

### Backend não conecta no MySQL

Confirme que o serviço do MySQL está rodando e com início automático:

```powershell
Get-Service *mysql*
```

Se estiver parado, inicie com `Start-Service <NomeDoServicoMySQL>` e, se necessário, `Set-Service <NomeDoServicoMySQL> -StartupType Automatic`.

### Gerenciamento rápido dos serviços

```powershell
# Verificar Status
C:\tools\nssm\win64\nssm.exe status LM-CampRL-Backend
C:\tools\nssm\win64\nssm.exe status LM-CampRL-Proxy

# Reiniciar
C:\tools\nssm\win64\nssm.exe restart LM-CampRL-Backend
C:\tools\nssm\win64\nssm.exe restart LM-CampRL-Proxy

# Parar
C:\tools\nssm\win64\nssm.exe stop LM-CampRL-Backend
C:\tools\nssm\win64\nssm.exe stop LM-CampRL-Proxy
```

Logs ficam em `backend/logs/` (backend) e `logs/` na raiz do projeto (proxy).

### Rotação e limpeza de logs

O NSSM rotaciona os logs (um arquivo novo a cada início do serviço ou a cada 10 MB), mas não apaga os antigos. Por isso os scripts de instalação configuram um *hook* (`AppEvents Start/Pre`) que roda `scripts/windows/cleanup-logs.ps1` antes de cada início do serviço. Ele apaga os logs rotacionados com mais de 30 dias, mantendo sempre os 5 mais recentes de cada tipo.

Para ativar a limpeza em serviços **já instalados** (PowerShell como Administrador):

```powershell
Set-Location "E:\03 - PROJETOS PARA PRATICAR\Camp Rocket League"
.\scripts\windows\enable-log-cleanup.ps1
```

Para rodar a limpeza manualmente (use `-WhatIf` para só simular):

```powershell
.\scripts\windows\cleanup-logs.ps1 -WhatIf
.\scripts\windows\cleanup-logs.ps1 -KeepDays 15
```

---

## v2 em produção (rede social)

A v2 roda como o serviço **`LM-CampRL-V2`** (a API, porta 3001). O site (`v2/apps/web/dist`) é servido pelo mesmo Caddy do proxy (`LM-CampRL-Proxy`), que manda `/api` para a API.

A produção usa banco, imagens e backups **próprios**, separados dos de teste:
- banco `camp_rl_prod`;
- `C:\CampRL\uploads` e `C:\CampRL\backups`.

### Instalação (uma vez)

1. **Banco de produção.** No MySQL:
   ```sql
   CREATE DATABASE camp_rl_prod;
   ```
2. **Configuração.** Copie `v2/apps/api/.env.production.example` para `v2/apps/api/.env.production` e preencha a senha do MySQL e o Gmail. Esse arquivo não vai para o Git.
   - **Senha de app do Gmail:** na conta Google que vai enviar os e-mails, ative a verificação em duas etapas e crie a senha em https://myaccount.google.com/apppasswords. Cole as 16 letras em `SMTP_PASS`, sem espaços.
3. **Build e banco.** PowerShell comum, na pasta do projeto:
   ```powershell
   Set-Location "E:\03 - PROJETOS PARA PRATICAR\Camp Rocket League"
   .\scripts\windows\update-v2.ps1
   ```
   O script roda `npm ci`, faz o build e aplica as migrations no `camp_rl_prod`.
4. **Ranking antigo (Temporada 0):**
   ```powershell
   .\scripts\windows\v2-prod.ps1 npm run legacy:import -w @camprl/api -- --dry-run
   .\scripts\windows\v2-prod.ps1 npm run legacy:import -w @camprl/api
   ```
   O `v2-prod.ps1` roda qualquer comando da v2 com a configuração de produção. Sem ele, o comando usa o banco de testes.
5. **Serviços e backup.** PowerShell **como Administrador**:
   - Adicione ao arquivo `hosts` a linha `127.0.0.1    antigo.camprl.com.br`. A linha do `campRL.com.br` já existe.
   - Rode:
     ```powershell
     .\scripts\windows\install-v2-service.ps1
     C:\tools\nssm\win64\nssm.exe start LM-CampRL-V2
     C:\tools\nssm\win64\nssm.exe set LM-CampRL-Proxy Start SERVICE_AUTO_START   # sobe com o Windows
     C:\tools\nssm\win64\nssm.exe restart LM-CampRL-Proxy                         # carrega o Caddyfile novo
     .\scripts\windows\schedule-v2-backup.ps1                                     # backup todo dia às 4h
     .\scripts\windows\enable-log-cleanup.ps1                                     # limpeza de logs dos serviços antigos
     ```
   - O app antigo (`LM-CampRL-Backend`) só precisa estar ligado se você quiser usar `antigo.camprl.com.br`.
6. **Sua conta de admin.** Como o cadastro é só por convite, gere o primeiro convite pelo terminal:
   ```powershell
   .\scripts\windows\v2-prod.ps1 npm run invite:create -w @camprl/api
   ```
   - abra o link mostrado e crie sua conta (o e-mail de confirmação chega no Gmail);
   - depois rode:
     ```powershell
     .\scripts\windows\v2-prod.ps1 npm run user:role -w @camprl/api -- seu@email.com ADMIN
     ```
   - saia e entre de novo no site. A partir daí, os convites saem pela tela **Convites** do menu.
7. **Conferir:**
   - `http://campRL.com.br/api/health` mostra `"status":"ok"`;
   - reinicie o PC e veja se o site volta sozinho.

### Acesso pelos amigos (Tailscale Funnel)

Com o **Tailscale Funnel**, a v2 fica na internet em um endereço fixo com HTTPS (`https://<seu-pc>.<sua-tailnet>.ts.net`), **sem custo**:
- sem abrir portas no roteador e sem mostrar o IP da sua casa;
- funciona mesmo com CGNAT da operadora.

O plano gratuito (Personal) é para uso não comercial. O Funnel ainda está em beta e tem um limite de banda que o Tailscale não divulga; para um grupo de amigos isso basta, porque os vídeos são embeds do YouTube e da Twitch.

**Segurança:**
- **Cadastro só por convite** (`REGISTRATION_MODE=invite`): o link é público, mas só entra quem recebeu um convite seu.
- **Exposição mínima:** só o site sai para a internet. A API escuta em `127.0.0.1`, o Caddy expõe a porta `8080` só para a própria máquina e o MySQL continua local.
- **Conta do Tailscale:** entre com Google ou GitHub **com verificação em duas etapas**. Quem controla essa conta controla o túnel.
- **IP dos visitantes:** pelo Funnel, todo visitante chega com o mesmo IP local. Por isso o limite de erros de senha conta por IP + e-mail, para o erro de um amigo não bloquear os outros.

**Como ligar (uma vez):**
1. Instale o Tailscale em https://tailscale.com/download/windows e entre na sua conta (grátis).
2. No painel do Tailscale (https://login.tailscale.com/admin/dns), confira se o **MagicDNS** está ligado.
3. PowerShell **como Administrador**, na pasta do projeto:
   ```powershell
   .\scripts\windows\enable-funnel.ps1
   ```
   - Na primeira vez, o Tailscale mostra um link para aprovar o HTTPS/Funnel. Aprove no navegador e rode o script de novo.
   - O script grava o endereço `https://….ts.net` no `APP_URL` do `.env.production`, faz `camprl.com.br` redirecionar para ele e reinicia os serviços.
4. Teste no celular **com o Wi-Fi desligado**: o site tem que abrir e o login tem que funcionar.
5. Mande convites: menu do usuário → **Convites** → **Gerar convite** → **Copiar link**.

**Manter no ar:**
- o PC precisa ficar ligado;
- em *Configurações → Sistema → Energia*, deixe "Suspender" como **Nunca**;
- o Tailscale, o `LM-CampRL-Proxy` e o `LM-CampRL-V2` sobem sozinhos com o Windows.

**Desligar o acesso pela internet** (a v2 volta a ser só local):
```powershell
.\scripts\windows\enable-funnel.ps1 -Off
```

**Mais tarde, se o projeto crescer:** compre um domínio (~R$40/ano) e troque o Funnel por um Cloudflare Tunnel. O site passa a ter um endereço bonito e o IP real dos visitantes, e só a configuração muda.

### Atualizar depois de cada fase

PowerShell **como Administrador**:
```powershell
.\scripts\windows\update-v2.ps1
```
O script para o serviço, faz `git pull`, `npm ci`, build e migrations e inicia o serviço de novo. O banco de produção é atualizado sem perder dados.

### Backup e restauração

- **Manual:** `.\scripts\windows\backup-v2.ps1`.
- **Agendado:** tarefa "CampRL v2 backup". O resultado de cada execução fica em `logs\v2-backup.log`.
- **Restaurar:** com o serviço `LM-CampRL-V2` parado, descompacte o `.sql.gz` de `C:\CampRL\backups` (7-Zip) e rode `mysql -u root -p camp_rl_prod < arquivo.sql`.

### Problemas

- **Logs:** `logs\v2-stdout.log` e `logs\v2-stderr.log`.
- **O login "não pega":** confira se `APP_URL` no `.env.production` é exatamente o endereço do navegador (`http://camprl.com.br`). Com outro endereço, a proteção CSRF recusa o login.
- **E-mail não chega:** procure "Falha ao enviar e-mail" no log. Normalmente é senha de app errada, ou a verificação em duas etapas está desligada.
- **Voltar para o app antigo:** pare o `LM-CampRL-V2` e use o `Caddyfile` da seção 3. O app antigo também continua em `http://antigo.camprl.com.br`.

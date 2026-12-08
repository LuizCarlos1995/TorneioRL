# Deploy no Windows (Local) - Camp Rocket League

Este guia cobre a configuração completa da aplicação Camp Rocket League para rodar como serviços nativos em segundo plano no Windows (sem precisar manter terminais abertos), utilizando um domínio local customizado.

Aqui **frontend e backend são um único processo Express** (escolha feita justamente para simplificar este deploy) — então só existem dois serviços Windows no total: o próprio Express, e o Caddy fazendo proxy reverso para expor a aplicação num domínio amigável.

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

Não há necessidade de servir arquivos estáticos nem separar rotas `/api` no Caddy — o Express já resolve tudo isso sozinho; o Caddy só repassa todo o tráfego.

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

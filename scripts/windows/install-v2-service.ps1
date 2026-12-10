# Instala a v2 (API) como servico do Windows: LM-CampRL-V2.
# Executar em um PowerShell aberto como Administrador, depois de:
#   1) criar v2\apps\api\.env.production (copie o .env.production.example)
#   2) rodar .\scripts\windows\update-v2.ps1 (instala, compila e aplica as migrations)
# O site (pasta v2\apps\web\dist) e servido pelo Caddy (servico LM-CampRL-Proxy).

param(
  [string]$ServiceName = "LM-CampRL-V2",
  [string]$ProjectDir = "",
  [string]$NodeExe = "C:\Program Files\nodejs\node.exe",
  [string]$NssmExe = "C:\tools\nssm\win64\nssm.exe"
)

$ErrorActionPreference = "Stop"

# No PowerShell 5.1, $PSScriptRoot nao fica disponivel no bloco param.
if (-not $ProjectDir) { $ProjectDir = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path }

$ApiDir = Join-Path $ProjectDir "v2\apps\api"
if (-not (Test-Path $NssmExe)) { throw "NSSM nao encontrado em: $NssmExe" }
if (-not (Test-Path $NodeExe)) { throw "Node nao encontrado em: $NodeExe" }
if (-not (Test-Path (Join-Path $ApiDir ".env.production"))) { throw "Falta v2\apps\api\.env.production (copie o .env.production.example)." }
if (-not (Test-Path (Join-Path $ApiDir "dist\server.js"))) { throw "Falta o build da API. Rode antes: .\scripts\windows\update-v2.ps1" }

$LogDir = Join-Path $ProjectDir "logs"
if (-not (Test-Path $LogDir)) { New-Item -ItemType Directory -Path $LogDir | Out-Null }

& $NssmExe install $ServiceName $NodeExe
& $NssmExe set $ServiceName AppDirectory $ApiDir
& $NssmExe set $ServiceName AppParameters "dist\server.js"
& $NssmExe set $ServiceName AppEnvironmentExtra "DOTENV_CONFIG_PATH=.env.production"
& $NssmExe set $ServiceName DisplayName "LM - Camp Rocket League v2 (API)"
& $NssmExe set $ServiceName Description "API da v2 do Camp Rocket League (rede social). O site e servido pelo Caddy."
& $NssmExe set $ServiceName Start SERVICE_AUTO_START
& $NssmExe set $ServiceName AppStdout (Join-Path $LogDir "v2-stdout.log")
& $NssmExe set $ServiceName AppStderr (Join-Path $LogDir "v2-stderr.log")
& $NssmExe set $ServiceName AppRotateFiles 1
& $NssmExe set $ServiceName AppRotateOnline 1
& $NssmExe set $ServiceName AppRotateBytes 10485760
& $NssmExe set $ServiceName AppExit Default Restart

# Apaga logs rotacionados antigos antes de cada inicio do servico.
$CleanupScript = Join-Path $ProjectDir "scripts\windows\cleanup-logs.ps1"
& $NssmExe set $ServiceName AppEvents Start/Pre "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$CleanupScript`""

Write-Host "Servico instalado: $ServiceName. Inicie com: $NssmExe start $ServiceName"

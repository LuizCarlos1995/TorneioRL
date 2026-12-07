param(
  [string]$ServiceName = "LM-CampRL-Proxy",
  [string]$ProjectDir = "E:\03 - PROJETOS PARA PRATICAR\Camp Rocket League",
  [string]$CaddyExe = "C:\tools\caddy\caddy.exe",
  [string]$NssmExe = "C:\tools\nssm\win64\nssm.exe"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $NssmExe)) { throw "NSSM nao encontrado em: $NssmExe" }
if (-not (Test-Path $CaddyExe)) { throw "Caddy nao encontrado em: $CaddyExe" }

$LogDir = Join-Path $ProjectDir "logs"
if (-not (Test-Path $LogDir)) { New-Item -ItemType Directory -Path $LogDir | Out-Null }

& $NssmExe install $ServiceName $CaddyExe
& $NssmExe set $ServiceName AppDirectory $ProjectDir
& $NssmExe set $ServiceName AppParameters "run --config Caddyfile"
& $NssmExe set $ServiceName DisplayName "LM - Camp Rocket League (Proxy)"
& $NssmExe set $ServiceName Description "Proxy reverso (Caddy) do dominio local do Camp Rocket League"
& $NssmExe set $ServiceName Start SERVICE_AUTO_START
& $NssmExe set $ServiceName AppStdout (Join-Path $LogDir "proxy-stdout.log")
& $NssmExe set $ServiceName AppStderr (Join-Path $LogDir "proxy-stderr.log")
& $NssmExe set $ServiceName AppRotateFiles 1
& $NssmExe set $ServiceName AppRotateOnline 1
& $NssmExe set $ServiceName AppRotateBytes 10485760
& $NssmExe set $ServiceName AppExit Default Restart

# Apaga logs rotacionados antigos antes de cada inicio do servico.
$CleanupScript = Join-Path $ProjectDir "scripts\windows\cleanup-logs.ps1"
& $NssmExe set $ServiceName AppEvents Start/Pre "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$CleanupScript`""

Write-Host "Servico instalado com sucesso: $ServiceName"

param(
  [string]$ServiceName = "LM-CampRL-Backend",
  [string]$BackendDir = "E:\03 - PROJETOS PARA PRATICAR\Camp Rocket League\backend",
  [string]$NodeExe = "C:\Program Files\nodejs\node.exe",
  [string]$NssmExe = "C:\tools\nssm\win64\nssm.exe"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $NssmExe)) { throw "NSSM nao encontrado em: $NssmExe" }
if (-not (Test-Path $NodeExe)) { throw "Node nao encontrado em: $NodeExe" }

$LogDir = Join-Path $BackendDir "logs"
if (-not (Test-Path $LogDir)) { New-Item -ItemType Directory -Path $LogDir | Out-Null }

& $NssmExe install $ServiceName $NodeExe
& $NssmExe set $ServiceName AppDirectory $BackendDir
& $NssmExe set $ServiceName AppParameters "src\server.js"
& $NssmExe set $ServiceName DisplayName "LM - Camp Rocket League (Backend)"
& $NssmExe set $ServiceName Description "API + frontend estatico do Camp Rocket League"
& $NssmExe set $ServiceName Start SERVICE_AUTO_START
& $NssmExe set $ServiceName AppStdout (Join-Path $LogDir "backend-stdout.log")
& $NssmExe set $ServiceName AppStderr (Join-Path $LogDir "backend-stderr.log")
& $NssmExe set $ServiceName AppRotateFiles 1
& $NssmExe set $ServiceName AppRotateOnline 1
& $NssmExe set $ServiceName AppRotateBytes 10485760
& $NssmExe set $ServiceName AppExit Default Restart

# Apaga logs rotacionados antigos antes de cada inicio do servico.
$CleanupScript = Join-Path (Split-Path $BackendDir -Parent) "scripts\windows\cleanup-logs.ps1"
& $NssmExe set $ServiceName AppEvents Start/Pre "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$CleanupScript`""

Write-Host "Servico instalado com sucesso: $ServiceName"

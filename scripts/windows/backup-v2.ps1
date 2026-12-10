# Backup do banco de PRODUCAO da v2, com log em logs\v2-backup.log.
# Usado pela tarefa agendada (schedule-v2-backup.ps1); tambem pode ser rodado a mao.

$ErrorActionPreference = "Stop"
$ProjectDir = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$LogDir = Join-Path $ProjectDir "logs"
if (-not (Test-Path $LogDir)) { New-Item -ItemType Directory -Path $LogDir | Out-Null }
$LogFile = Join-Path $LogDir "v2-backup.log"

"[$(Get-Date -Format s)] iniciando backup" | Out-File -FilePath $LogFile -Append -Encoding utf8
& (Join-Path $PSScriptRoot "v2-prod.ps1") npm run db:backup -w @camprl/api *>> $LogFile
$code = $LASTEXITCODE
"[$(Get-Date -Format s)] fim (codigo $code)" | Out-File -FilePath $LogFile -Append -Encoding utf8
exit $code

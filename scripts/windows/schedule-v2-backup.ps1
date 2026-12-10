# Agenda o backup diario do banco de PRODUCAO da v2 (tarefa "CampRL v2 backup").
# Executar em um PowerShell aberto como Administrador. Para mudar o horario:
#   .\scripts\windows\schedule-v2-backup.ps1 -At 03:30
# Os arquivos vao para BACKUP_DIR do .env.production (guarda os BACKUP_KEEP mais recentes).
# O resultado de cada execucao fica em logs\v2-backup.log.

param(
  [string]$TaskName = "CampRL v2 backup",
  [string]$At = "04:00"
)

$ErrorActionPreference = "Stop"
$script = Join-Path $PSScriptRoot "backup-v2.ps1"

$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$script`""
$trigger = New-ScheduledTaskTrigger -Daily -At $At
# Roda mesmo sem ninguem logado; se o PC estiver desligado na hora, roda quando ligar.
$principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 1)

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
Write-Host "Backup agendado todo dia as $At. Teste agora com: Start-ScheduledTask -TaskName `"$TaskName`""

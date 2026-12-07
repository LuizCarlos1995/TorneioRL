# Ativa a limpeza automatica de logs nos servicos JA instalados
# (para instalacoes novas, os scripts install-*-service.ps1 ja fazem isso).
# Executar em um PowerShell aberto como Administrador.

param(
  [string]$ProjectDir = "",
  [string]$NssmExe = "C:\tools\nssm\win64\nssm.exe",
  [string[]]$Services = @("LM-CampRL-Backend", "LM-CampRL-Proxy")
)

$ErrorActionPreference = "Stop"

# No PowerShell 5.1, $PSScriptRoot nao fica disponivel no bloco param.
if (-not $ProjectDir) { $ProjectDir = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path }

if (-not (Test-Path $NssmExe)) { throw "NSSM nao encontrado em: $NssmExe" }

$cleanupScript = Join-Path $ProjectDir "scripts\windows\cleanup-logs.ps1"
$hook = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$cleanupScript`""

foreach ($svc in $Services) {
  & $NssmExe set $svc AppEvents Start/Pre $hook
  if ($LASTEXITCODE -ne 0) { throw "Falha ao configurar o hook em $svc (rode como Administrador)." }
  Write-Host "Limpeza automatica de logs ativada em: $svc"
}

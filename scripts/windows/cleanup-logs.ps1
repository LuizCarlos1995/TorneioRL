# Remove logs rotacionados antigos do Camp Rocket League.
#
# O NSSM ja rotaciona os logs (AppRotateFiles/AppRotateOnline/AppRotateBytes),
# criando arquivos como "backend-stdout-20260709T021852.992.log", mas nunca apaga
# os antigos. Este script apaga os rotacionados com mais de -KeepDays dias,
# mantendo sempre os -KeepMin mais recentes de cada tipo e os arquivos ativos
# (backend-stdout.log, proxy-stderr.log etc.).
#
# Roda automaticamente antes de cada inicio dos servicos (hook "AppEvents Start/Pre"
# do NSSM, configurado pelos scripts install-*-service.ps1 / enable-log-cleanup.ps1),
# mas tambem pode ser executado manualmente:
#   .\scripts\windows\cleanup-logs.ps1 -WhatIf

[CmdletBinding(SupportsShouldProcess = $true)]
param(
  [string]$ProjectDir = "",
  [int]$KeepDays = 30,
  [int]$KeepMin = 5
)

$ErrorActionPreference = "Continue"

# No PowerShell 5.1, $PSScriptRoot nao fica disponivel no bloco param.
if (-not $ProjectDir) { $ProjectDir = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path }

$logDirs = @(
  (Join-Path $ProjectDir "logs"),
  (Join-Path $ProjectDir "backend\logs")
)

# Arquivos rotacionados: <prefixo>-AAAAMMDDTHHMMSS.mmm.log
$rotatedPattern = '^(?<prefix>.+)-\d{8}T\d{6}\.\d{3}\.log$'
$cutoff = (Get-Date).AddDays(-$KeepDays)
$removed = 0

foreach ($dir in $logDirs) {
  if (-not (Test-Path $dir)) { continue }

  $rotated = Get-ChildItem -Path $dir -File -Filter *.log |
    Where-Object { $_.Name -match $rotatedPattern } |
    ForEach-Object {
      $null = $_.Name -match $rotatedPattern
      [pscustomobject]@{ File = $_; Prefix = $Matches.prefix }
    }

  foreach ($group in ($rotated | Group-Object Prefix)) {
    $ordered = $group.Group | Sort-Object { $_.File.LastWriteTime } -Descending
    $candidates = $ordered | Select-Object -Skip $KeepMin |
      Where-Object { $_.File.LastWriteTime -lt $cutoff }

    foreach ($item in $candidates) {
      if ($PSCmdlet.ShouldProcess($item.File.FullName, "Remover log antigo")) {
        Remove-Item -LiteralPath $item.File.FullName -Force -ErrorAction SilentlyContinue
        if (-not (Test-Path -LiteralPath $item.File.FullName)) { $removed++ }
      }
    }
  }
}

Write-Host "Limpeza de logs concluida: $removed arquivo(s) removido(s) (mais de $KeepDays dias, mantendo os $KeepMin mais recentes de cada tipo)."
exit 0

# Abre a v2 para os amigos pela internet com o Tailscale Funnel (gratis, HTTPS, sem abrir
# portas no roteador). Executar em um PowerShell aberto como Administrador, depois de:
#   1) instalar o Tailscale (https://tailscale.com/download/windows) e entrar na sua conta
#   2) ter a v2 instalada (update-v2.ps1 + install-v2-service.ps1)
#
# O que o script faz:
#   - liga o Funnel: https://<pc>.<tailnet>.ts.net -> http://127.0.0.1:8080 (Caddy)
#   - grava esse endereco no APP_URL do v2\apps\api\.env.production (guarda uma copia .bak)
#   - faz o camprl.com.br redirecionar para ele e reinicia o proxy e a v2
#
# Para desligar o acesso pela internet: .\scripts\windows\enable-funnel.ps1 -Off

param(
  [switch]$Off,
  [string]$TailscaleExe = "C:\Program Files\Tailscale\tailscale.exe",
  [string]$NssmExe = "C:\tools\nssm\win64\nssm.exe",
  [string]$LocalUrl = "http://camprl.com.br"
)

$ErrorActionPreference = "Stop"
$ProjectDir = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$EnvFile = Join-Path $ProjectDir "v2\apps\api\.env.production"

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { throw "Rode este script num PowerShell como Administrador." }
if (-not (Test-Path $TailscaleExe)) { throw "Tailscale nao encontrado em $TailscaleExe. Instale em https://tailscale.com/download/windows" }
if (-not (Test-Path $EnvFile)) { throw "Falta $EnvFile (copie o .env.production.example)." }

function Set-AppUrl([string]$url) {
  Copy-Item -LiteralPath $EnvFile -Destination "$EnvFile.bak" -Force
  $lines = Get-Content -LiteralPath $EnvFile -Encoding UTF8
  $found = $false
  $lines = $lines | ForEach-Object {
    if ($_ -match '^\s*APP_URL\s*=') { $found = $true; "APP_URL=$url" } else { $_ }
  }
  if (-not $found) { $lines += "APP_URL=$url" }
  # UTF-8 sem BOM (o PowerShell 5.1 poria um BOM com -Encoding UTF8).
  [System.IO.File]::WriteAllLines($EnvFile, [string[]]$lines, (New-Object System.Text.UTF8Encoding $false))
  Write-Host "APP_URL=$url gravado em .env.production (copia anterior em .env.production.bak)."
}

function Restart-Services([string]$publicUrl) {
  if ($publicUrl) {
    & $NssmExe set LM-CampRL-Proxy AppEnvironmentExtra "CAMPRL_PUBLIC_URL=$publicUrl" | Out-Null
  } else {
    & $NssmExe reset LM-CampRL-Proxy AppEnvironmentExtra | Out-Null
  }
  foreach ($svc in @("LM-CampRL-Proxy", "LM-CampRL-V2")) {
    if (Get-Service -Name $svc -ErrorAction SilentlyContinue) {
      & $NssmExe restart $svc | Out-Null
      Write-Host "Reiniciado: $svc"
    }
  }
}

if ($Off) {
  & $TailscaleExe funnel reset
  Set-AppUrl $LocalUrl
  Restart-Services ""
  Write-Host "Acesso pela internet desligado. A v2 volta a abrir so em $LocalUrl." -ForegroundColor Green
  exit 0
}

$status = & $TailscaleExe status --json | ConvertFrom-Json
if ($status.BackendState -ne "Running") { throw "O Tailscale nao esta conectado. Abra o Tailscale e entre na sua conta." }
$dnsName = $status.Self.DNSName.TrimEnd(".")
if (-not $dnsName) { throw "Nao achei o nome do PC no Tailscale. Ative o MagicDNS no painel (DNS > MagicDNS)." }
$publicUrl = "https://$dnsName"

Write-Host "Ligando o Funnel em $publicUrl ..." -ForegroundColor Cyan
Write-Host "(Na primeira vez o Tailscale pode mostrar um link para voce aprovar o Funnel/HTTPS no navegador.)"
& $TailscaleExe funnel --bg 8080
if ($LASTEXITCODE -ne 0) { throw "O Tailscale recusou o Funnel. Aprove o link mostrado acima e rode o script de novo." }

Set-AppUrl $publicUrl
Restart-Services $publicUrl

Write-Host ""
Write-Host "Pronto! A v2 esta na internet em: $publicUrl" -ForegroundColor Green
Write-Host "Teste no celular com o Wi-Fi desligado. Gere convites em $publicUrl/admin/convites"

# Atualiza a v2 em producao: baixa o codigo, instala dependencias, compila e
# aplica as migrations no banco de producao. Se o servico LM-CampRL-V2 ja
# estiver instalado, ele e parado antes (o npm ci troca arquivos que a API usa)
# e iniciado no fim; nesse caso, rode como Administrador.
# Uso (na pasta do projeto): .\scripts\windows\update-v2.ps1

param(
  [string]$ServiceName = "LM-CampRL-V2",
  [string]$NssmExe = "C:\tools\nssm\win64\nssm.exe",
  [switch]$SkipPull
)

$ErrorActionPreference = "Stop"
$ProjectDir = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$V2Dir = Join-Path $ProjectDir "v2"
$Prod = Join-Path $PSScriptRoot "v2-prod.ps1"

function Invoke-Step([string]$title, [scriptblock]$block) {
  Write-Host "==> $title" -ForegroundColor Cyan
  & $block
  if ($LASTEXITCODE -ne 0) { throw "Falhou: $title" }
}

$svc = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
if ($svc) {
  $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  if (-not $isAdmin) { throw "O servico $ServiceName esta instalado: rode este script num PowerShell como Administrador." }
}

Push-Location $ProjectDir
try {
  if (-not $SkipPull) { Invoke-Step "git pull" { git pull --ff-only } }
  if ($svc) { Invoke-Step "parando $ServiceName" { & $NssmExe stop $ServiceName } }
  Push-Location $V2Dir
  try {
    Invoke-Step "npm ci" { npm ci }
    Invoke-Step "build (shared, api, web)" { npm run build }
  } finally { Pop-Location }
  Invoke-Step "migrations no banco de producao" { & $Prod npx prisma migrate deploy --schema apps/api/prisma/schema.prisma }
} finally {
  Pop-Location
  if ($svc) {
    & $NssmExe start $ServiceName
    if ($LASTEXITCODE -eq 0) { Write-Host "Servico $ServiceName iniciado." -ForegroundColor Green }
    else { Write-Warning "Nao consegui iniciar $ServiceName. Veja logs\v2-stderr.log." }
  }
}

if (-not $svc) {
  Write-Host "Pronto. Servico ainda nao instalado: rode .\scripts\windows\install-v2-service.ps1 como Administrador." -ForegroundColor Green
}

# Roda um comando da v2 usando a configuracao de PRODUCAO (v2\apps\api\.env.production).
# Exemplos (na pasta do projeto):
#   .\scripts\windows\v2-prod.ps1 npm run user:role -w @camprl/api -- voce@email.com ADMIN
#   .\scripts\windows\v2-prod.ps1 npm run legacy:import -w @camprl/api -- --dry-run
#   .\scripts\windows\v2-prod.ps1 npm run db:backup -w @camprl/api
# As variaveis do arquivo valem so para este comando (nao ficam no seu terminal).

$ErrorActionPreference = "Stop"
if ($args.Count -eq 0) { throw "Informe o comando. Ex.: .\scripts\windows\v2-prod.ps1 npm run db:backup -w @camprl/api" }

$ProjectDir = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$V2Dir = Join-Path $ProjectDir "v2"
$EnvFile = Join-Path $V2Dir "apps\api\.env.production"
if (-not (Test-Path $EnvFile)) { throw "Nao encontrei $EnvFile. Copie o .env.production.example e preencha." }

# Carrega KEY=VALOR (ignora comentarios e linhas vazias; tira aspas externas).
$saved = @{}
foreach ($line in Get-Content -LiteralPath $EnvFile -Encoding UTF8) {
  if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') {
    $name = $Matches[1]
    $value = $Matches[2].Trim()
    if ($value.Length -ge 2 -and (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'")))) {
      $value = $value.Substring(1, $value.Length - 2)
    }
    $saved[$name] = [Environment]::GetEnvironmentVariable($name, "Process")
    [Environment]::SetEnvironmentVariable($name, $value, "Process")
  }
}
$saved["DOTENV_CONFIG_PATH"] = $env:DOTENV_CONFIG_PATH
$env:DOTENV_CONFIG_PATH = $EnvFile

Push-Location $V2Dir
try {
  $cmd = $args[0]
  $rest = @()
  if ($args.Count -gt 1) { $rest = $args[1..($args.Count - 1)] }
  & $cmd @rest
  $code = $LASTEXITCODE
} finally {
  Pop-Location
  foreach ($k in $saved.Keys) { [Environment]::SetEnvironmentVariable($k, $saved[$k], "Process") }
}
exit $code

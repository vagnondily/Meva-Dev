# ═══════════════════════════════════════════════
#   MEVA IA — Sauvegarde de la base de données
# ═══════════════════════════════════════════════

$ErrorActionPreference = "Stop"

$backupDir = Join-Path (Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)) "backups"
if (-not (Test-Path $backupDir)) {
    New-Item -ItemType Directory -Path $backupDir | Out-Null
}

$timestamp = Get-Date -Format "yyyy-MM-dd_HHmmss"
$backupFile = Join-Path $backupDir "meva_backup_$timestamp.sql"

Write-Host "📦 Sauvegarde en cours..." -ForegroundColor Yellow

# Charge les variables d'environnement
$envFile = Join-Path (Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)) ".env"
$envVars = @{}
Get-Content $envFile | Where-Object { $_ -match '^\s*([^#][^=]*)=(.*)$' } | ForEach-Object {
    $envVars[$matches[1].Trim()] = $matches[2].Trim()
}

$dbUser = $envVars["POSTGRES_USER"]
$dbName = $envVars["POSTGRES_DB"]

docker exec meva_postgres pg_dump -U $dbUser $dbName > $backupFile

if (Test-Path $backupFile) {
    $size = [math]::Round((Get-Item $backupFile).Length / 1MB, 2)
    Write-Host "✅ Sauvegarde réussie : $backupFile ($size MB)" -ForegroundColor Green
} else {
    Write-Host "❌ Échec de la sauvegarde." -ForegroundColor Red
}

# Nettoyage : garde seulement les 10 dernières sauvegardes
Get-ChildItem $backupDir -Filter "meva_backup_*.sql" |
    Sort-Object CreationTime -Descending |
    Select-Object -Skip 10 |
    Remove-Item -Force

Write-Host "🗂️  Sauvegardes conservées : 10 plus récentes" -ForegroundColor Gray

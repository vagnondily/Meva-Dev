# ═══════════════════════════════════════════════
#   MEVA IA — Restauration de la base de données
#   Usage : .\restore-database.ps1 -BackupFile "chemin\vers\backup.sql"
# ═══════════════════════════════════════════════

param(
    [Parameter(Mandatory=$true)]
    [string]$BackupFile
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $BackupFile)) {
    Write-Host "❌ Fichier de sauvegarde introuvable : $BackupFile" -ForegroundColor Red
    exit 1
}

Write-Host "⚠️  ATTENTION : Cette opération va remplacer toutes les données actuelles." -ForegroundColor Yellow
$confirm = Read-Host "Tapez 'CONFIRMER' pour continuer"

if ($confirm -ne "CONFIRMER") {
    Write-Host "Opération annulée." -ForegroundColor Gray
    exit 0
}

$envFile = Join-Path (Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)) ".env"
$envVars = @{}
Get-Content $envFile | Where-Object { $_ -match '^\s*([^#][^=]*)=(.*)$' } | ForEach-Object {
    $envVars[$matches[1].Trim()] = $matches[2].Trim()
}

$dbUser = $envVars["POSTGRES_USER"]
$dbName = $envVars["POSTGRES_DB"]

Write-Host "📥 Restauration en cours..." -ForegroundColor Yellow

Get-Content $BackupFile | docker exec -i meva_postgres psql -U $dbUser $dbName

Write-Host "✅ Restauration terminée." -ForegroundColor Green
Write-Host "🔄 Redémarrage du backend recommandé : docker compose restart backend" -ForegroundColor Gray

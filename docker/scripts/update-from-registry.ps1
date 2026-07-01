# ═══════════════════════════════════════════════
#   MEVA IA — Mise à jour depuis GHCR
#   À exécuter sur un poste CONNECTÉ à internet,
#   puis transférer les images vers le serveur offline
#   via `docker save` / `docker load` si nécessaire.
# ═══════════════════════════════════════════════

param(
    [string]$Repository = "",
    [string]$Tag = "latest"
)

$ErrorActionPreference = "Stop"

if (-not $Repository) {
    Write-Host "Usage : .\update-from-registry.ps1 -Repository '<organisation>/meva-ai' [-Tag 'v1.1.0']" -ForegroundColor Yellow
    exit 1
}

Write-Host "📥 Téléchargement des images depuis GitHub Container Registry..." -ForegroundColor Cyan

docker pull "ghcr.io/$Repository/meva-backend:$Tag"
docker pull "ghcr.io/$Repository/meva-frontend:$Tag"

Write-Host "✅ Images téléchargées." -ForegroundColor Green
Write-Host ""
Write-Host "Pour transférer ces images vers un serveur offline :" -ForegroundColor White
Write-Host "  docker save ghcr.io/$Repository/meva-backend:$Tag -o meva-backend.tar" -ForegroundColor Gray
Write-Host "  docker save ghcr.io/$Repository/meva-frontend:$Tag -o meva-frontend.tar" -ForegroundColor Gray
Write-Host "  # Copiez les fichiers .tar sur le serveur offline, puis :" -ForegroundColor Gray
Write-Host "  docker load -i meva-backend.tar" -ForegroundColor Gray
Write-Host "  docker load -i meva-frontend.tar" -ForegroundColor Gray
Write-Host ""
Write-Host "Puis redémarrez les services :" -ForegroundColor White
Write-Host "  docker compose up -d" -ForegroundColor Gray

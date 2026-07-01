# ═══════════════════════════════════════════════
#   MEVA IA — Diagnostic rapide du système
# ═══════════════════════════════════════════════

Write-Host "═══════════════════════════════════════════" -ForegroundColor Cyan
Write-Host "   MEVA IA — Diagnostic système" -ForegroundColor Cyan
Write-Host "═══════════════════════════════════════════" -ForegroundColor Cyan
Write-Host ""

Write-Host "📦 État des conteneurs :" -ForegroundColor Yellow
docker compose ps
Write-Host ""

Write-Host "💾 Utilisation des ressources :" -ForegroundColor Yellow
docker stats --no-stream --format "table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}"
Write-Host ""

Write-Host "🧠 Modèles IA installés :" -ForegroundColor Yellow
try {
    docker exec meva_ollama ollama list
} catch {
    Write-Host "   ⚠️  Impossible de contacter Ollama" -ForegroundColor Red
}
Write-Host ""

Write-Host "🌐 Test de connectivité API :" -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri "http://localhost/api/status" -UseBasicParsing -TimeoutSec 5
    $status = $response.Content | ConvertFrom-Json
    Write-Host "   Backend    : ✅" -ForegroundColor Green
    Write-Host "   PostgreSQL : $(if ($status.postgres) { '✅' } else { '❌' })" -ForegroundColor $(if ($status.postgres) { 'Green' } else { 'Red' })
    Write-Host "   Redis      : $(if ($status.redis) { '✅' } else { '❌' })" -ForegroundColor $(if ($status.redis) { 'Green' } else { 'Red' })
    Write-Host "   Ollama     : $(if ($status.ollama) { '✅' } else { '❌' })" -ForegroundColor $(if ($status.ollama) { 'Green' } else { 'Red' })
} catch {
    Write-Host "   ❌ L'API ne répond pas. Vérifiez que les conteneurs sont démarrés." -ForegroundColor Red
}

Write-Host ""
Write-Host "💿 Espace disque utilisé par Docker :" -ForegroundColor Yellow
docker system df

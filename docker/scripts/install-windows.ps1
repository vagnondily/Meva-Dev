# ═══════════════════════════════════════════════════════════════
#   MEVA Intelligence Platform — Guide d'installation Windows
#   (Docker Engine via WSL2, PAS Docker Desktop)
# ═══════════════════════════════════════════════════════════════

Write-Host "═══════════════════════════════════════════════════════" -ForegroundColor Cyan
Write-Host "   MEVA Intelligence Platform — Installation Windows"   -ForegroundColor Cyan
Write-Host "═══════════════════════════════════════════════════════" -ForegroundColor Cyan
Write-Host ""
Write-Host "Ce projet utilise Docker Engine via WSL2 Ubuntu (sans Docker Desktop)." -ForegroundColor White
Write-Host ""
Write-Host "ÉTAPES D'INSTALLATION :" -ForegroundColor Yellow
Write-Host ""
Write-Host "1. Ouvrir Ubuntu WSL2 (Start → Ubuntu)" -ForegroundColor White
Write-Host ""
Write-Host "2. Si Docker Engine n'est pas installé :" -ForegroundColor White
Write-Host "   curl -fsSL https://get.docker.com | sh" -ForegroundColor Gray
Write-Host "   sudo usermod -aG docker `$USER && newgrp docker" -ForegroundColor Gray
Write-Host "   sudo apt-get install docker-compose-plugin" -ForegroundColor Gray
Write-Host "   sudo service docker start" -ForegroundColor Gray
Write-Host ""
Write-Host "3. Naviguer vers le dossier du projet (depuis WSL) :" -ForegroundColor White
Write-Host "   cd /mnt/c/Applications/meva-ai  (ou votre chemin)" -ForegroundColor Gray
Write-Host ""
Write-Host "4. Lancer le script d'installation WSL :" -ForegroundColor White
Write-Host "   bash docker/scripts/install-wsl.sh" -ForegroundColor Gray
Write-Host ""
Write-Host "5. Accéder à l'application :" -ForegroundColor White
Write-Host "   http://localhost:9000" -ForegroundColor Cyan
Write-Host ""
Write-Host "Pour ouvrir Ubuntu WSL depuis PowerShell :" -ForegroundColor Gray
Write-Host "  wsl -d Ubuntu" -ForegroundColor Gray
Write-Host ""

# Ouvrir WSL directement
$openWSL = Read-Host "Ouvrir Ubuntu WSL maintenant ? [O/n]"
if ($openWSL -ne 'n' -and $openWSL -ne 'N') {
  $projectPath = $PSScriptRoot -replace '\\', '/' -replace '^([A-Z]):', { "/mnt/$($args[0].ToLower())" }
  Start-Process "wsl" -ArgumentList "-d Ubuntu -- bash -c `"cd '$projectPath/../..' && bash docker/scripts/install-wsl.sh`""
}

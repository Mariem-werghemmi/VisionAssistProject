# VisionAssist - démarre le serveur YOLO dans Docker (sur le PC)
#   Clic droit sur le fichier > "Exécuter avec PowerShell", ou :  .\demarrer_serveur.ps1
# Prérequis : Docker Desktop ouvert.

Set-Location $PSScriptRoot

Write-Host "1/3  Construction de l'image (la 1re fois : quelques minutes)..." -ForegroundColor Cyan
$env:DOCKER_BUILDKIT = "1"
docker build -f serveur/Dockerfile -t visionassist-serveur .
if ($LASTEXITCODE -ne 0) { Write-Host "Echec du build : Docker Desktop est-il ouvert ?" -ForegroundColor Red; exit 1 }

Write-Host "2/3  Lancement du conteneur..." -ForegroundColor Cyan
docker rm -f visionassist 2>$null | Out-Null
docker run -d --name visionassist -p 8000:8000 --restart unless-stopped visionassist-serveur | Out-Null

Write-Host "3/3  Attente du chargement du modèle..." -ForegroundColor Cyan
Start-Sleep -Seconds 8
try {
    $r = Invoke-RestMethod http://127.0.0.1:8000/api/health -TimeoutSec 10
    Write-Host "Serveur prêt : $($r | ConvertTo-Json -Compress)" -ForegroundColor Green
} catch {
    Write-Host "Le serveur démarre encore : réessaie http://127.0.0.1:8000/api/health dans 10 secondes." -ForegroundColor Yellow
}

$ip = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.InterfaceAlias -like "Wi*" -and $_.IPAddress -notlike "169.*" } | Select-Object -First 1).IPAddress
Write-Host ""
Write-Host "Adresse du serveur pour la Raspberry Pi :  http://${ip}:8000" -ForegroundColor Green
Write-Host "Sur la Pi :  bash lancer_pi.sh http://${ip}:8000"

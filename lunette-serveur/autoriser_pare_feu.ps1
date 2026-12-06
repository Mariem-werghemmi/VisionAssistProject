# VisionAssist - autorise la Raspberry Pi à joindre le serveur (port 8000)
# À lancer UNE fois, dans PowerShell ouvert en ADMINISTRATEUR.
New-NetFirewallRule -DisplayName "VisionAssist serveur 8000" -Direction Inbound -Protocol TCP -LocalPort 8000 -Action Allow -Profile Any
Write-Host "Port 8000 autorisé." -ForegroundColor Green

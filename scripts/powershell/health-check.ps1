# PowerShell Health Check — T092
param([string]$Namespace = "")

Write-Host "=== IKAI Graph Health Check ==="

if ($Namespace) {
    ikai lint --namespace $Namespace --suggest --json
} else {
    ikai lint --suggest --json
}

Write-Host ""
Write-Host "=== Health check complete ==="

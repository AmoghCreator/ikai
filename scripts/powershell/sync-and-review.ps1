# PowerShell Sync and Review — T091
Write-Host "=== IKAI Sync and Review ==="

Write-Host "[1/2] Syncing subscribed namespaces..."
ikai sync --json

Write-Host ""
Write-Host "[2/2] Checking for open proposals..."
ikai lint --show-proposals --json

Write-Host ""
Write-Host "=== Sync and review complete ==="

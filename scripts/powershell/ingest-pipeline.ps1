# PowerShell Ingest Pipeline — T090
# Usage: .\scripts\powershell\ingest-pipeline.ps1 -SourceFile <path> -Namespace <ns>
param(
    [Parameter(Mandatory=$true)][string]$SourceFile,
    [Parameter(Mandatory=$true)][string]$Namespace
)

Write-Host "=== IKAI Ingest Pipeline ==="
Write-Host "Source:    $SourceFile"
Write-Host "Namespace: $Namespace"
Write-Host ""

Write-Host "[1/3] Ingesting source..."
ikai ingest $SourceFile --namespace $Namespace

Write-Host ""
Write-Host "[2/3] Linting namespace..."
ikai lint --namespace $Namespace --suggest

Write-Host ""
Write-Host "[3/3] Rendering all wiki pages..."
ikai render --all --namespace $Namespace

Write-Host ""
Write-Host "=== Pipeline complete ==="

# Builds the Kerno program in GitHub Actions and drops the artifacts into
# .\target\ — the local Windows host cannot link the MSVC-hosted Solana
# toolchain because the Windows SDK import libs are missing (see
# docs/REBOOT-RESUME.md §Build).
#
# Usage:  pwsh -File scripts\ci-build.ps1            # push current commit + wait
#         pwsh -File scripts\ci-build.ps1 -NoPush    # reuse the last run
param(
    [switch]$NoPush
)

$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

if (-not $NoPush) {
    git push origin HEAD 2>&1 | Out-Null
    Write-Host "pushed $(git rev-parse --short HEAD) -> workflow" -ForegroundColor Cyan
    Start-Sleep -Seconds 6
}

$id = gh run list --workflow build-program.yml --limit 1 --json databaseId --jq '.[0].databaseId'
if (-not $id) { throw "no workflow run found — is the repo pushed?" }
Write-Host "watching run $id ..." -ForegroundColor Cyan

gh run watch $id --exit-status --interval 15 | Out-Null
if ($LASTEXITCODE -ne 0) {
    gh run view $id --log-failed | Select-Object -Last 40
    throw "build failed (run $id)"
}

gh run download $id -n kerno-build -D .
$so = 'target/deploy/kerno.so'
if (-not (Test-Path $so)) { throw "artifact missing: $so" }
Write-Host ("built {0:N0} bytes -> {1}" -f (Get-Item $so).Length, $so) -ForegroundColor Green
Get-ChildItem target/idl/*.json, target/types/*.ts -ErrorAction SilentlyContinue |
    ForEach-Object { Write-Host ("  {0}" -f $_.FullName) -ForegroundColor Green }

# Deploys the built .so to devnet under the project's program ID.
# Requires: target/deploy/kerno.so (scripts\ci-build.ps1) + funded admin.
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

$env:Path = "C:\Users\Emmanuel\.kerno-tools\bin;C:\Users\Emmanuel\.kerno-tools\solana-release\bin;$env:Path"

$so         = 'target/deploy/kerno.so'
$programKey = 'target/deploy/kerno-keypair.json'
$rpc        = 'https://api.devnet.solana.com'

if (-not (Test-Path $so))         { throw "missing $so — run scripts\ci-build.ps1 first" }
if (-not (Test-Path $programKey)) { throw "missing $programKey" }

$id = solana-keygen pubkey $programKey
Write-Host "program id : $id"
Write-Host "so size    : $('{0:N0}' -f (Get-Item $so).Length) bytes"
Write-Host "balance    : $(solana balance --url $rpc)"

solana program deploy $so --program-id $programKey --url $rpc
if ($LASTEXITCODE -ne 0) { throw "deploy failed" }

Write-Host ""
Write-Host "deployed: https://explorer.solana.com/address/$id?cluster=devnet" -ForegroundColor Green
Write-Host "next     : npx tsx scripts/e2e.ts" -ForegroundColor Green

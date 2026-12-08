# Deploys the built .so to devnet under the project's program ID.
# Requires: target/deploy/kerno.so (scripts\ci-build.ps1) + funded admin.
param(
    [string]$Rpc = 'https://api.devnet.solana.com'
)

$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

# Use the Solana CLI from PATH when present, else the local toolchain drop.
if (-not (Get-Command solana -ErrorAction SilentlyContinue)) {
    $tools = Join-Path $env:USERPROFILE '.kerno-tools'
    $env:Path = "$tools\bin;$tools\solana-release\bin;$env:Path"
}
if (-not (Get-Command solana -ErrorAction SilentlyContinue)) {
    throw "solana CLI not found on PATH or in ~/.kerno-tools"
}

$so         = 'target/deploy/kerno.so'
$programKey = 'target/deploy/kerno-keypair.json'
$rpc        = $Rpc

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
Write-Host "next     : npx tsx --env-file=.env scripts/e2e.ts" -ForegroundColor Green

# Post-reboot resume checklist (SAC fix applied 2026-11-19 20:57)

## What was done
- Smart App Control was blocking ALL freshly-compiled executables (cargo build
  scripts → cargo/anchor builds impossible; also blocked solana-keygen).
- Fix: registry `HKLM\SYSTEM\CurrentControlSet\Control\CI\Policy`
  `VerifiedAndReputablePolicyState = 0` (SAC off), applied via elevation.
- The kernel CI driver only applies SAC state at **boot** → reboot required.
  (Verified: ahash build-script still blocked at 21:00 despite registry=0.)

## After reboot — verify first
```powershell
# 1. registry should still be 0
(Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\CI\Policy').VerifiedAndReputablePolicyState
# 2. fresh compile + run must succeed
$t = "$env:TEMP\wdac-probe3"; mkdir $t -Force | Out-Null
Set-Content "$t\main.rs" 'fn main(){ println!("post-reboot-ok"); }'
& rustc "$t\main.rs" -o "$t\p3.exe"; & "$t\p3.exe"   # expect: post-reboot-ok
```
If blocked again: Windows Security → App & browser control → Smart App
Control → Off (UI), reboot once more.

## Background jobs that DIED at reboot (restart them)
1. platform-tools download (curl, resumable):
   `curl -L -C - --retry 8 -o C:\Users\Emmanuel\.kerno-tools\platform-tools-v1.57-windows.tar.bz2 https://github.com/anza-xyz/platform-tools/releases/download/v1.57/platform-tools-windows-x86_64.tar.bz2`
   then extract to staging and place at `%USERPROFILE%\.cache\solana\v1.57\platform-tools\`
   (expected size 582353576 bytes; verify before extract).
   Alternative: `cargo-build-sbf --install-only --tools-version v1.57` may work now.
2. Devnet airdrop patient drip (rate-limited faucet): target balances
   admin 4.0 / sponsor 1.5 / demo 1.0 SOL, one attempt per ~3 min.
   Admin AHwqF8PV… / sponsor D7iphAYd… / demo 4dCLoqCP… (0 SOL at reboot).

## Resume order
1. Verify SAC off (above).
2. `cargo test --lib` in C:\Users\Emmanuel\kerno — 17 tests (FPMM properties,
   sweeps, classify).
3. Build: **`pwsh -File scripts\ci-build.ps1`** — builds in GitHub Actions
   (`zachbuilds26/kerno`, private) and drops `target/deploy/kerno.so` +
   `target/idl/kerno.json` locally. The local `anchor build` is still blocked
   on missing Windows SDK import libs (`kernel32.lib`) — the MSVC-hosted
   Solana toolchain needs them even though the default `rustc` host is GNU.
4. `pwsh -File scripts\deploy.ps1` → devnet deploy under
   `9hYXc9eyzHTMNcMoCX5ejaunJG4qhSRatpQjCyCEpb3m`.
5. `npx tsx scripts/e2e.ts` (~15–20 min: waits for a real window boundary).
6. Collateral: **custom devnet mint** `BDVBJrse1k68UVCkshdMqtbcmXYiAhkvnF4BRm7LTLs2`
   (6 decimals, 5M supply, admin = mint authority, admin ATA
   `FGbUBPQQb1mK6QWzgZ1JVbBnEUwNNTBWBjXjwZE5urMA`). Circle's faucet
   (20 USDC/2h, mint `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`) is no
   longer used. e2e seeds 4.9M and the demo wallet holds 100.

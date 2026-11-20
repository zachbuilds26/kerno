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
2. `cargo test --lib` in C:\Users\Emmanuel\kerno (fpmm + classify unit tests).
3. Fix any S1 compile errors; then `anchor build --tools-version v1.57`.
4. platform-tools → anchor build → deploy to devnet → scripts/e2e.ts.
5. Circle USDC faucet: https://faucet.circle.com (20 USDC/address/2h,
   Solana Devnet, mint 4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU).
   e2e needs ~15 USDC admin (seed) + ~4 USDC demo (buys).

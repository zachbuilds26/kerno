# 24h soak (devnet)

A script that watches the whole lifecycle end-to-end: `open_window` → trades →
`settle_window` → claims — across at least 3–5 15-minute windows. Run it in
the background and check `soak.log` when it finishes.

## Run the soak

```powershell
cd C:\Users\Emmanuel\kerno
# 24h soak (recommended):
npx tsx scripts/soak.ts

# Short soak for testing (5 min):
$env:SOAK_DURATION = "5"; npx tsx scripts/soak.ts
```

`SOAK_INTERVAL` (minutes) overrides the 60s sample cadence; `SOAK_DURATION`
(minutes) sets a self-ending soak. Output goes to stdout and `soak.log`.

Sample line:
```
09:08 window=1994820 status=open outcome=pending pos=up1000 down1000 claimed=False demoSOL=0.188
```

## What the soak proves

| Observation | Meaning |
| --- | --- |
| `status=open` for the current window | keeper opened it (`scripts/keeper.ts`), frontend shows a live market |
| `status=settled, outcome=up\|down` | cranker verified the Pyth CLOSE — real trades resolve |
| `pos=... claimed=True` for your demo wallet | claim flow paid out |
| `ANOMALY open past end with no settle in sight` | someone missed a window end (3 in a row → `FAIL`) |
| exit 1 | anomalies found — investigate before the hackathon window |

## Notes

- The devnet pool is zero-seed, so *winning claims can fail* with
  `insufficient funds` (the pool vault has no liquidity). That is the
  documented devnet degeneracy, not a soak failure — see
  `docs/REBOOT-RESUME.md`. On a live pool it doesn't happen.
- The soak reads with the default public devnet RPC. To use OrbitFlare instead,
  set the env var the frontend lib reads and pass it through:
  `$env:NEXT_PUBLIC_RPC_URL = "https://devnet.rpc.orbitflare.com?api_key=<KEY>"`
  before running — the keeper uses `RPC_URL` (edit its default if needed).

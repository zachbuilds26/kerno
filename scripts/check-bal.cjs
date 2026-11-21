// Prints each address's SOL balance (devnet). Usage: node scripts/check-bal.cjs <addr>...
const { Connection, PublicKey } = require("@solana/web3.js");
const RPC = "https://api.devnet.solana.com";
const c = new Connection(RPC);
(async () => {
  for (const k of process.argv.slice(2)) {
    try {
      const b = await c.getBalance(new PublicKey(k));
      console.log((b / 1e9).toFixed(4), k);
    } catch (e) {
      console.log("ERR", k, e.message);
    }
  }
})();

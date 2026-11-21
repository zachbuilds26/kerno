/**
 * Make the Pyth receiver loadable on modern Node.
 *
 * `@pythnetwork/pyth-solana-receiver` -> `@pythnetwork/solana-utils` ->
 * `jito-ts@3.0.1` -> its own nested `@solana/web3.js@1.77.4`. That old build
 * `require`s `rpc-websockets/dist/lib/client`, a subpath that rpc-websockets
 * v9 deleted (and v9 is exactly what our top-level `@solana/web3.js@1.99`
 * needs for `CommonClient`). Merely importing the receiver therefore throws
 * `ERR_PACKAGE_PATH_NOT_EXPORTED` before any user code runs.
 *
 * Kerno never submits Jito bundles, so jito-ts only has to *load*. Deleting
 * its private web3.js copy makes it resolve the hoisted 1.99, whose API is a
 * superset of what jito-ts imports.
 *
 * Runs on `npm install` / `npm ci` (postinstall), so the tree stays fixed
 * without hand-editing node_modules.
 */
const { existsSync, rmSync } = require("node:fs");
const { join } = require("node:path");

const nested = join(
  __dirname,
  "..",
  "node_modules",
  "jito-ts",
  "node_modules",
  "@solana",
  "web3.js",
);

if (existsSync(nested)) {
  rmSync(nested, { recursive: true, force: true });
  console.log(
    "[fix-jito] removed jito-ts' private @solana/web3.js@1.77 (needs rpc-websockets v8 paths)",
  );
}

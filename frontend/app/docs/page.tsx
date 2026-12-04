import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, ArrowRight } from "lucide-react";
import DocsLayout from "@/components/docs/DocsLayout";

export const metadata: Metadata = {
  title: "Docs | Kerno",
  description:
    "How Kerno's 15-minute Bitcoin up/down market works: rounds, pricing, payouts, welcome funds, claims, Pyth settlement, contracts and the risks of the devnet preview.",
  openGraph: {
    type: "article",
    locale: "en_US",
    siteName: "Kerno",
    title: "Kerno docs — know the clock before you call it",
    description:
      "The round, the price, the payout and the risks of a 15-minute Bitcoin market on Solana.",
    images: [
      {
        url: "/og-image.jpg",
        width: 1280,
        height: 426,
        alt: "Kerno — outcome market that settles in minutes.",
      },
    ],
  },
};

const QUICK = [
  {
    n: "01",
    title: "What Kerno is",
    body: "One clock, two sides, settled on-chain.",
    href: "#overview",
  },
  {
    n: "02",
    title: "How a round runs",
    body: "From opening price to payout in 15 minutes.",
    href: "#round-lifecycle",
  },
  {
    n: "03",
    title: "Read the risks",
    body: "Devnet funds, total loss, oracle liveness.",
    href: "#risks",
  },
  {
    n: "04",
    title: "Place a call",
    body: "Connect a wallet and open the live market.",
    href: "/markets",
  },
] as const;

const WALLETS = [
  { name: "Phantom", logo: "/wallets/phantom.svg" },
  { name: "Solflare", logo: "/wallets/solflare.svg" },
  { name: "Backpack", logo: "/wallets/backpack.svg" },
  { name: "Magic Eden", logo: "/wallets/magic-eden.svg" },
];

const CONTRACTS = [
  {
    label: "Program",
    value: "9hYXc9eyzHTMNcMoCX5ejaunJG4qhSRatpQjCyCEpb3m",
    note: "Anchor market program",
  },
  {
    label: "USDC mint",
    value: "BDVBJrse1k68UVCkshdMqtbcmXYiAhkvnF4BRm7LTLs2",
    note: "6 decimals · devnet",
  },
  {
    label: "Keeper / admin",
    value: "AHwqF8PVx1xku9WGvyPEJCxmKSsyW7ghAKAn9R8FSAF2",
    note: "Opens and settles windows, mints the welcome grant",
  },
  {
    label: "Config PDA",
    value: "H1VMr3qnLu1Ey3ESTCXPtKfgvBUWAsmubh2Fbi825GLu",
    note: "Fee split and oracle feed",
  },
  {
    label: "Treasury PDA",
    value: "3DKi6pKq6nLiVgnCbpz9dTjCzx48zCE1LsdkNwynF76L",
    note: "Receives the 0.5% platform slice",
  },
];

function Section({
  id,
  n,
  kicker,
  title,
  children,
}: {
  id: string;
  n: string;
  kicker: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} data-docs-section className="docs-section">
      <div className="docs-kicker">
        <span className="n">{n}</span>
        <span className="slash">/</span>
        {kicker}
      </div>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export default function DocsPage() {
  return (
    <div className="docs-page">
      <div className="shell">
        <DocsLayout>
          <article className="docs-article">
            <header className="docs-hero">
              <div className="docs-eyebrow">
                <span className="dot" aria-hidden="true" />
                Documentation
                <span className="sep">/</span>
                Devnet preview
              </div>
              <h1>
                Know the clock
                <br />
                before you <em>call it.</em>
              </h1>
              <p className="docs-lede">
                Kerno is a self-custodial, 15-minute Bitcoin up/down market on
                Solana. These docs explain the round, the price, the payout and
                the risks — in the order you will meet them.
              </p>

              <div className="docs-quick">
                {QUICK.map((item) => {
                  const inner = (
                    <>
                      <span className="q-n">{item.n}</span>
                      <span className="q-copy">
                        <b>{item.title}</b>
                        <small>{item.body}</small>
                      </span>
                      {item.href.startsWith("/") ? (
                        <ArrowUpRight className="q-arr" size={15} strokeWidth={2.4} />
                      ) : (
                        <ArrowRight className="q-arr" size={15} strokeWidth={2.4} />
                      )}
                    </>
                  );
                  return item.href.startsWith("/") ? (
                    <Link key={item.n} href={item.href} className="docs-quick-card">
                      {inner}
                    </Link>
                  ) : (
                    <a key={item.n} href={item.href} className="docs-quick-card">
                      {inner}
                    </a>
                  );
                })}
              </div>

              <div className="docs-stats" aria-label="Kerno at a glance">
                <div>
                  <b>15 min</b>
                  <span>per round</span>
                </div>
                <div>
                  <b>96</b>
                  <span>rounds a day</span>
                </div>
                <div>
                  <b>$1.00</b>
                  <span>per winning share</span>
                </div>
                <div>
                  <b>1%</b>
                  <span>fee per fill</span>
                </div>
                <div>
                  <b>0.02 SOL</b>
                  <span>welcome gift</span>
                </div>
              </div>

              <div className="docs-note warn">
                <b>Devnet only.</b> Kerno is running on Solana devnet with test
                USDC. Nothing here is real money, and no balance is a promise of
                future value.
              </div>
            </header>

            <Section id="overview" n="01" kicker="Start here" title="What Kerno is">
              <p>
                Kerno turns Bitcoin&apos;s next 15 minutes into a two-sided
                market. Every window asks one question: will the BTC/USD price be{" "}
                <b>higher</b> or <b>lower</b> at the close than it was at the
                open?
              </p>
              <p>
                You buy shares on the side you think wins. If you are right, each
                share pays <b>$1.00 in USDC</b>. If you are wrong, the shares pay
                nothing. There is no leverage and no liquidation — the most you
                can lose is what you put in.
              </p>
              <p>
                Stakes sit in a program-owned vault, the result comes from
                Pyth&apos;s on-chain BTC/USD price, and settlement is a
                permissionless crank. Kerno&apos;s keeper runs the clock and seeds
                each pool, but it cannot change the outcome or move your
                position.
              </p>

              <div className="docs-cards">
                <div className="docs-card">
                  <b>Self-custodial</b>
                  <span>
                    Your USDC stays in your wallet until you sign a call. The
                    program vault holds stakes; only the rules can move them.
                  </span>
                </div>
                <div className="docs-card">
                  <b>On-chain resolution</b>
                  <span>
                    Open and close prices are recorded on Solana. Settlement is
                    replayable and does not depend on a house decision.
                  </span>
                </div>
                <div className="docs-card">
                  <b>Funded on first connect</b>
                  <span>
                    A new wallet receives $100 of devnet USDC and 0.02 SOL for
                    network fees, so the first trade works immediately.
                  </span>
                </div>
                <div className="docs-card">
                  <b>Always a counterparty</b>
                  <span>
                    A fixed-product pool prices both sides. No order book, no
                    waiting for someone to take the other side.
                  </span>
                </div>
              </div>
            </Section>

            <Section
              id="how-it-works"
              n="02"
              kicker="Start here"
              title="How it works"
            >
              <p>
                A round has three moments. Everything in Kerno is built around
                them.
              </p>

              <div className="docs-steps">
                <div className="docs-step">
                  <span className="docs-step-n">01</span>
                  <div>
                    <b>The window opens</b>
                    <p>
                      Every 15 minutes, aligned to <code>:00</code>,{" "}
                      <code>:15</code>, <code>:30</code> and <code>:45</code> UTC,
                      the keeper opens a market, records the Pyth opening price
                      and seeds the pool with protocol-owned USDC.
                    </p>
                  </div>
                </div>
                <div className="docs-step">
                  <span className="docs-step-n">02</span>
                  <div>
                    <b>You pick a side</b>
                    <p>
                      Enter an amount and choose <b>Higher</b> or <b>Lower</b>.
                      The pool quotes your shares on-chain. Your wallet signs and
                      pays the tiny network fee from the SOL it received on first
                      connect, and the position is yours.
                    </p>
                  </div>
                </div>
                <div className="docs-step">
                  <span className="docs-step-n">03</span>
                  <div>
                    <b>The close settles it</b>
                    <p>
                      When the clock hits zero, a Pyth price published at or after
                      the close is compared with the open. Winning shares pay
                      $1.00 each. A tie is a Push and refunds the stake.
                    </p>
                  </div>
                </div>
              </div>

              <div className="docs-note">
                <b>One clock, one market.</b> If you miss a window, the next one
                opens on the next quarter hour. There is no queue and no waiting
                list.
              </div>
            </Section>

            <Section
              id="round-lifecycle"
              n="03"
              kicker="Start here"
              title="Round lifecycle"
            >
              <p>
                The program moves a market through a one-way state machine. These
                are the states you will see in the app and on-chain.
              </p>

              <div className="docs-table-wrap">
                <table className="docs-table">
                  <thead>
                    <tr>
                      <th>Phase</th>
                      <th>Clock</th>
                      <th>What happens</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td data-label="Phase">
                        <b>Open</b>
                      </td>
                      <td className="mono" data-label="Clock">T−15:00</td>
                      <td data-label="What happens">
                        Keeper opens the market, records the Pyth opening price
                        and seeds the pool.
                      </td>
                    </tr>
                    <tr>
                      <td data-label="Phase">
                        <b>Trading</b>
                      </td>
                      <td className="mono" data-label="Clock">T−15:00 → T−00:45</td>
                      <td data-label="What happens">
                        Buys are accepted. Each fill is priced by the pool at the
                        moment it lands.
                      </td>
                    </tr>
                    <tr>
                      <td data-label="Phase">
                        <b>Cutoff</b>
                      </td>
                      <td className="mono" data-label="Clock">T−00:45</td>
                      <td data-label="What happens">
                        New entries stop. Nobody can trade on a nearly-known
                        close.
                      </td>
                    </tr>
                    <tr>
                      <td data-label="Phase">
                        <b>Close</b>
                      </td>
                      <td className="mono" data-label="Clock">T−00:00</td>
                      <td data-label="What happens">
                        The window ends. The market waits for a close price
                        published at or after this moment.
                      </td>
                    </tr>
                    <tr>
                      <td data-label="Phase">
                        <b>Settle</b>
                      </td>
                      <td className="mono" data-label="Clock">after close</td>
                      <td data-label="What happens">
                        A permissionless crank compares open and close and writes
                        Up, Down or Push. The keeper does this automatically.
                      </td>
                    </tr>
                    <tr>
                      <td data-label="Phase">
                        <b>Claim</b>
                      </td>
                      <td className="mono" data-label="Clock">any time after</td>
                      <td data-label="What happens">
                        Winners claim $1 per share; a Push refunds the stake. The
                        position is marked claimed.
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <p>
                Window IDs are derived from the clock:{" "}
                <code>window_id = unix_time / 900</code>. That makes every round
                deterministic and easy to verify.
              </p>
            </Section>

            <Section
              id="wallets-gas"
              n="04"
              kicker="Your money"
              title="Wallets and gas"
            >
              <p>
                Kerno connects to injected Solana wallets. Your keys stay in the
                wallet — Kerno never asks for a seed phrase or a private key.
              </p>

              <div className="docs-wallets">
                {WALLETS.map((wallet) => (
                  <span className="docs-wallet" key={wallet.name}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={wallet.logo}
                      alt=""
                      width={20}
                      height={20}
                      loading="lazy"
                    />
                    {wallet.name}
                  </span>
                ))}
              </div>

              <h3>Your first connect includes SOL</h3>
              <p>
                The first time a wallet connects, Kerno sends <b>0.02 SOL</b>{" "}
                along with the $100 of devnet USDC. Network fees on Solana are
                fractions of a cent, so that covers plenty of rounds. Your wallet
                signs every trade and pays the fee from that SOL.
              </p>
              <p>
                If the SOL runs out, top up from a faucet below. Kerno does not
                take custody of your wallet or your funds at any point.
              </p>

              <h3>Need more devnet SOL?</h3>
              <p>
                Faucets are useful if you want to move funds around outside the
                app. They rate-limit aggressively, so try one at a time.
              </p>
              <pre className="docs-code">
                <code>solana airdrop 2 &lt;YOUR_ADDRESS&gt; --url devnet</code>
              </pre>
              <p>
                Web faucets:{" "}
                <a
                  href="https://faucet.solana.com"
                  target="_blank"
                  rel="noreferrer"
                >
                  faucet.solana.com
                </a>{" "}
                and{" "}
                <a
                  href="https://faucet.helius.dev"
                  target="_blank"
                  rel="noreferrer"
                >
                  faucet.helius.dev
                </a>
                . Select Devnet in both.
              </p>
            </Section>

            <Section
              id="welcome"
              n="05"
              kicker="Your money"
              title="Your first $100"
            >
              <p>
                The first time a wallet connects, Kerno sends{" "}
                <b>$100 of devnet USDC</b> and <b>0.02 SOL</b> straight to it.
                This is a real devnet token transfer, not a credit line: it sits
                in your wallet and you can move it, spend it or keep it.
              </p>
              <div className="docs-cards">
                <div className="docs-card">
                  <b>One per wallet</b>
                  <span>
                    The grant is recorded server-side the first time it is sent.
                    Reconnecting does not create a second one.
                  </span>
                </div>
                <div className="docs-card">
                  <b>Yours to keep</b>
                  <span>
                    Devnet USDC is a test token. It has no monetary value, but it
                    behaves like USDC inside Kerno.
                  </span>
                </div>
              </div>
              <p>
                If the balance does not appear, check that your wallet is on
                Solana devnet, then refresh. A missing USDC token account is
                created automatically on your first transaction.
              </p>
            </Section>

            <Section
              id="positions-claims"
              n="06"
              kicker="Your money"
              title="Positions and claims"
            >
              <p>
                <b>Positions</b> lists every call you have made, one row per
                side per round, with its shares, cost, status and claimable
                amount.{" "}
                <b>Portfolio</b> shows net worth, assets, activity and 24-hour
                PnL.
              </p>
              <p>
                After a round settles, a winning position shows a{" "}
                <b>Claim</b> button. The drawer confirms the payout, your wallet
                signs, and the success card appears as soon as the transaction is
                sent. The USDC lands in your wallet a moment later. Claims are
                one-shot: the program marks the position before it transfers, so
                it cannot be claimed twice.
              </p>
              <div className="docs-note ok">
                <b>One claim per position.</b> The claim covers every share you
                hold in that round, and the network fee is the usual fraction of
                a cent. Losing positions have nothing to claim.
              </div>
              <p>
                The current devnet app is built around holding a call to
                settlement. The on-chain program also includes a sell
                instruction, exercised in the test suite, but early exit is not
                exposed in the app yet.
              </p>
            </Section>

            <Section
              id="trading"
              n="07"
              kicker="Trading"
              title="Higher or Lower"
            >
              <p>
                A call is a bet on the direction of BTC/USD over the window. You
                are not buying Bitcoin itself and you are not trading a
                derivative with leverage.
              </p>

              <div className="docs-sides">
                <div className="docs-side-card-lg up">
                  <span>Higher</span>
                  <b>Close &gt; open</b>
                  <p>
                    You think Bitcoin finishes the window above the opening
                    price. Winning shares pay $1.00 each.
                  </p>
                </div>
                <div className="docs-side-card-lg down">
                  <span>Lower</span>
                  <b>Close &lt; open</b>
                  <p>
                    You think Bitcoin finishes below the opening price. Winning
                    shares pay $1.00 each.
                  </p>
                </div>
              </div>

              <p>
                If the close is exactly equal to the open, the round is a{" "}
                <a href="#push">Push</a> and both sides are refunded. There is no
                third side to buy.
              </p>
              <p>
                Entries stop <b>45 seconds</b> before the close. The cutoff is
                enforced on-chain, not just in the UI. It keeps the last moment
                of the round from becoming a race against a price everyone can
                already see.
              </p>
            </Section>

            <Section
              id="pricing"
              n="08"
              kicker="Trading"
              title="Pricing and shares"
            >
              <p>
                Kerno uses a fixed-product market maker (FPMM). A pool holds USDC
                and shares on both sides, and keeps the product of the two
                reserves in balance. A balanced pool reads roughly{" "}
                <b>50¢ / 50¢</b>; buying one side makes it more expensive and the
                other side cheaper.
              </p>
              <p>
                Your dollars buy shares. A share is worth <b>$1.00</b> if its
                side wins and <b>$0.00</b> if it loses. A higher price means fewer
                shares for the same amount, so the payout is smaller — but the
                market is pricing that side as more likely.
              </p>

              <div className="docs-table-wrap">
                <table className="docs-table">
                  <thead>
                    <tr>
                      <th>You spend</th>
                      <th>Price</th>
                      <th>Shares</th>
                      <th>If right</th>
                      <th>If wrong</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="mono" data-label="You spend">$10.00</td>
                      <td className="mono" data-label="Price">50¢</td>
                      <td className="mono" data-label="Shares">≈ 20.0</td>
                      <td className="mono" data-label="If right">≈ $20.00</td>
                      <td className="mono" data-label="If wrong">$0.00</td>
                    </tr>
                    <tr>
                      <td className="mono" data-label="You spend">$10.00</td>
                      <td className="mono" data-label="Price">70¢</td>
                      <td className="mono" data-label="Shares">≈ 14.3</td>
                      <td className="mono" data-label="If right">≈ $14.30</td>
                      <td className="mono" data-label="If wrong">$0.00</td>
                    </tr>
                    <tr>
                      <td className="mono" data-label="You spend">$10.00</td>
                      <td className="mono" data-label="Price">90¢</td>
                      <td className="mono" data-label="Shares">≈ 11.1</td>
                      <td className="mono" data-label="If right">≈ $11.10</td>
                      <td className="mono" data-label="If wrong">$0.00</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="docs-caption">
                Illustrative, before the 1% fill fee. The ticket always shows the
                live quote.
              </p>

              <h3>The quote can move</h3>
              <p>
                The ticket previews the current pool price. The final fill is
                priced on-chain when your transaction lands, so a large trade or
                a fast-moving pool can produce a slightly different number. The
                app never hides a fill behind an off-chain order book.
              </p>
            </Section>

            <Section
              id="payouts-fees"
              n="09"
              kicker="Trading"
              title="Payouts and fees"
            >
              <p>
                A winning share pays <b>$1.00</b>, always. Payouts are shown with
                two decimals and paid in USDC to your wallet when you claim.
              </p>
              <p>
                Kerno charges a <b>1% fee on every fill</b>. It is charged in
                USDC at the moment of the trade and split down the middle:
              </p>

              <div className="docs-table-wrap">
                <table className="docs-table">
                  <thead>
                    <tr>
                      <th>Slice</th>
                      <th>Share of the 1%</th>
                      <th>What it does</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td data-label="Slice">
                        <b>Pool</b>
                      </td>
                      <td className="mono" data-label="Share of the 1%">0.5%</td>
                      <td data-label="What it does">
                        Stays in the pool, deepening protocol-owned liquidity for
                        future rounds.
                      </td>
                    </tr>
                    <tr>
                      <td data-label="Slice">
                        <b>Treasury</b>
                      </td>
                      <td className="mono" data-label="Share of the 1%">0.5%</td>
                      <td data-label="What it does">
                        Funds operations and ongoing development.
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p>
                There is no fee to claim and no fee to hold a position. The 1%
                fill fee is the only charge. A Push refunds the full stake and
                the platform slice is reversed, so a tie is not a loss.
              </p>
            </Section>

            <Section id="push" n="10" kicker="Trading" title="Push rounds">
              <p>
                A Push happens when the close price is exactly equal to the open
                price at Pyth&apos;s precision. It is rare, but it is a defined
                outcome rather than an error.
              </p>
              <ul>
                <li>
                  There is no winner and no loser. Each position is refunded its
                  full USDC stake.
                </li>
                <li>
                  The 1% platform slice is absorbed back into the pool, so the
                  treasury does not take a fee on a tie.
                </li>
                <li>
                  You still claim — the refund is a claim like any other, and
                  costs the usual fraction of a cent in network fees.
                </li>
              </ul>
              <div className="docs-note">
                <b>Why a tie is possible.</b> Pyth reports prices at a fixed
                exponent. Kerno scales both prices to the same exponent and
                compares the integers, so equality is exact, not a rounded
                guess.
              </div>
            </Section>

            <Section
              id="settlement"
              n="11"
              kicker="Protocol"
              title="Settlement and oracle"
            >
              <p>
                Kerno does not run a house price feed. Each window records an
                opening price from Pyth&apos;s verified BTC/USD pull oracle, and
                settlement accepts a close update that was published{" "}
                <b>at or after the window end</b>.
              </p>
              <ul>
                <li>
                  The update must come from Kerno&apos;s configured feed. A
                  mismatched feed is rejected.
                </li>
                <li>
                  The close must be fresh — the program enforces a 30-second
                  maximum age.
                </li>
                <li>
                  Prices are scaled to a common exponent before comparison, so
                  different Pyth exponents cannot flip the result.
                </li>
                <li>
                  Settlement is a one-way transition. A market cannot be settled
                  twice.
                </li>
              </ul>
              <p>
                Cranks are permissionless: anyone can open or settle a window.
                Kerno runs a keeper so users do not have to, but the keeper is a
                convenience, not an authority. If the Pyth feed is quiet,
                settlement waits for a valid close rather than inventing one.
              </p>
            </Section>

            <Section id="security" n="12" kicker="Protocol" title="Security">
              <p>
                Kerno is devnet software, not a mainnet production system. The
                design still takes the obvious failure modes seriously.
              </p>
              <ul>
                <li>
                  <b>Program-owned vaults.</b> User stakes sit in PDA token
                  accounts. No admin instruction can transfer them out; only
                  buys, sells, settlements and claims can move value.
                </li>
                <li>
                  <b>One-shot claims.</b> The position is marked claimed and the
                  reserve is decremented before the token transfer, so a re-entry
                  or replay cannot pay twice.
                </li>
                <li>
                  <b>Solvency cap.</b> The pool must always cover the larger of
                  the refund floor and the winning shares. Treasury sweeps are
                  capped by the same rule, at settlement and during fee
                  collection.
                </li>
                <li>
                  <b>Mint checks.</b> Vaults and user token accounts are validated
                  against the configured devnet USDC mint, so a lookalike token
                  cannot be substituted.
                </li>
                <li>
                  <b>Checked math.</b> Value math uses checked integer
                  arithmetic, with rounding that favours the pool, not the user.
                </li>
              </ul>
              <div className="docs-note warn">
                <b>Use test funds only.</b> Devnet can be reset, RPCs can fail,
                and software can have bugs. Never send mainnet assets to these
                addresses.
              </div>
            </Section>

            <Section id="contracts" n="13" kicker="Protocol" title="Contracts">
              <p>
                Everything below is on <b>Solana devnet</b>. The program and mint
                addresses are the source of truth for the app; the keeper
                address is an operational wallet, not a token contract.
              </p>

              <div className="docs-table-wrap">
                <table className="docs-table docs-contracts">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Address</th>
                      <th>Role</th>
                    </tr>
                  </thead>
                  <tbody>
                    {CONTRACTS.map((row) => (
                      <tr key={row.label}>
                        <td data-label="Name">
                          <b>{row.label}</b>
                        </td>
                        <td className="mono" data-label="Address">
                          <a
                            href={`https://explorer.solana.com/address/${row.value}?cluster=devnet`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {row.value.slice(0, 8)}…{row.value.slice(-6)}
                            <ArrowUpRight size={11} strokeWidth={2.4} />
                          </a>
                        </td>
                        <td data-label="Role">{row.note}</td>
                      </tr>
                    ))}
                    <tr>
                      <td data-label="Name">
                        <b>Oracle</b>
                      </td>
                      <td className="mono" data-label="Address">
                        <a
                          href="https://pyth.network/price-feeds/crypto-btc-usd"
                          target="_blank"
                          rel="noreferrer"
                        >
                          Pyth BTC/USD
                          <ArrowUpRight size={11} strokeWidth={2.4} />
                        </a>
                      </td>
                      <td data-label="Role">Verified pull oracle, checked on-chain</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="docs-caption">
                Full addresses:{" "}
                <code>9hYXc9eyzHTMNcMoCX5ejaunJG4qhSRatpQjCyCEpb3m</code> ·{" "}
                <code>BDVBJrse1k68UVCkshdMqtbcmXYiAhkvnF4BRm7LTLs2</code>
              </p>
            </Section>

            <Section id="faq" n="14" kicker="Reference" title="FAQ">
              <details className="docs-faq">
                <summary>Is this real money?</summary>
                <p>
                  No. Kerno is on Solana devnet and uses a devnet USDC mint.
                  Tokens have no monetary value and the program is not a
                  mainnet deployment.
                </p>
              </details>
              <details className="docs-faq">
                <summary>Do I need SOL to trade?</summary>
                <p>
                  Not on day one. Your first connect sends 0.02 SOL for network
                  fees, which is enough for many rounds. If it runs out, top up
                  from a devnet faucet.
                </p>
              </details>
              <details className="docs-faq">
                <summary>How do I get USDC?</summary>
                <p>
                  Connect a wallet. The first connect sends $100 of devnet USDC
                  and 0.02 SOL, once per wallet. There is no separate deposit
                  step.
                </p>
              </details>
              <details className="docs-faq">
                <summary>What happens if the close equals the open?</summary>
                <p>
                  The round is a Push. Both sides are refunded their full stake
                  and the platform fee is reversed. You claim the refund like any
                  other payout.
                </p>
              </details>
              <details className="docs-faq">
                <summary>Can I sell before the close?</summary>
                <p>
                  The on-chain program includes a sell instruction, and the test
                  suite exercises it. The current devnet app keeps positions to
                  settlement; early exit is not exposed in the UI yet.
                </p>
              </details>
              <details className="docs-faq">
                <summary>Who sets the odds?</summary>
                <p>
                  The pool does. A fixed-product market maker prices both sides
                  from the shares in the pool. A balanced pool is around 50/50;
                  your own fills move the price.
                </p>
              </details>
              <details className="docs-faq">
                <summary>What if the keeper goes down?</summary>
                <p>
                  Settlement is permissionless, so anyone can crank it. The
                  close still has to be a valid Pyth update published at or after
                  the window end, so a late crank cannot change the result.
                </p>
              </details>
              <details className="docs-faq">
                <summary>Which wallets are supported?</summary>
                <p>
                  Phantom, Solflare, Backpack and Magic Eden through their
                  injected Solana providers. Your keys stay in the wallet.
                </p>
              </details>
              <details className="docs-faq">
                <summary>Has Kerno been audited?</summary>
                <p>
                  The repository records three internal pre-deployment review
                  passes, plus 32 Rust tests and end-to-end devnet runs. That is
                  not a formal third-party audit, and the app remains a devnet
                  preview.
                </p>
              </details>
            </Section>

            <Section id="risks" n="15" kicker="Reference" title="Risks">
              <p>
                Read this before you put anything into a round. The list is short
                but it is real.
              </p>
              <div className="docs-risks">
                <div className="docs-risk">
                  <span>01</span>
                  <b>You can lose your stake</b>
                  <p>
                    If the close goes the other way, your shares are worth zero.
                    There is no leverage and no liquidation, but the loss can be
                    the full amount you put in.
                  </p>
                </div>
                <div className="docs-risk">
                  <span>02</span>
                  <b>Devnet only</b>
                  <p>
                    Devnet USDC is a test token. The cluster can be reset, RPCs
                    can fail, and balances have no monetary value.
                  </p>
                </div>
                <div className="docs-risk">
                  <span>03</span>
                  <b>Settlement is fail-closed</b>
                  <p>
                    A close price must be published at or after the window end.
                    If the feed is quiet, settlement and claims wait. The program
                    does not fall back to a guessed price.
                  </p>
                </div>
                <div className="docs-risk">
                  <span>04</span>
                  <b>Smart contract risk</b>
                  <p>
                    The program is reviewed and tested, but software can have
                    bugs. Only use funds you are prepared to lose, and never send
                    mainnet assets.
                  </p>
                </div>
                <div className="docs-risk">
                  <span>05</span>
                  <b>Quotes can move</b>
                  <p>
                    The ticket is a preview. Your fill is priced when the
                    transaction lands, so a fast-moving pool can change the
                    number of shares you receive.
                  </p>
                </div>
                <div className="docs-risk">
                  <span>06</span>
                  <b>Your wallet, your keys</b>
                  <p>
                    Kerno is self-custodial. If you lose your wallet or sign a
                    malicious transaction elsewhere, Kerno cannot recover your
                    funds.
                  </p>
                </div>
              </div>
              <p>
                Prediction markets are restricted in some jurisdictions. You are
                responsible for checking that using Kerno is lawful where you
                are. Nothing here is investment advice.
              </p>
            </Section>

            <Section id="glossary" n="16" kicker="Reference" title="Glossary">
              <dl className="docs-glossary">
                <dt>Window</dt>
                <dd>
                  A 15-minute market, aligned to :00 / :15 / :30 / :45 UTC.
                </dd>
                <dt>Open / strike</dt>
                <dd>
                  The Pyth BTC/USD price recorded when the window is opened.
                </dd>
                <dt>Close</dt>
                <dd>
                  The Pyth BTC/USD price published at or after the window end,
                  used to settle.
                </dd>
                <dt>Higher / Lower</dt>
                <dd>
                  The two sides of a call: close above the open, or close below
                  it.
                </dd>
                <dt>Share</dt>
                <dd>
                  A claim on $1.00 if your side wins. Shares are priced by the
                  pool, not fixed at 50¢.
                </dd>
                <dt>FPMM</dt>
                <dd>
                  Fixed-product market maker. The pool that prices both sides and
                  holds the liquidity.
                </dd>
                <dt>Push</dt>
                <dd>
                  An exact tie between open and close. Both sides are refunded.
                </dd>
                <dt>Settle</dt>
                <dd>
                  The one-way transition that writes the outcome after the close.
                </dd>
                <dt>Crank</dt>
                <dd>
                  A permissionless call that opens or settles a window. The keeper
                  does it automatically.
                </dd>
                <dt>Position</dt>
                <dd>
                  Your shares, cost and claimed flag for one market.
                </dd>
                <dt>Claim</dt>
                <dd>
                  Redeeming a winning payout or a Push refund into your wallet.
                </dd>
                <dt>PDA</dt>
                <dd>
                  Program-derived address. A deterministic account owned by the
                  program, used for vaults and state.
                </dd>
              </dl>
            </Section>

            <div className="docs-next">
              <Link href="/markets">
                <span>Next</span>
                <b>Place your first call in the live round</b>
                <ArrowUpRight className="arr" size={20} strokeWidth={2.2} />
              </Link>
            </div>

            <p className="docs-footnote">
              Kerno is an independent devnet project. Bitcoin and USDC are
              trademarks of their respective owners. Last updated 3 December
              2026.
            </p>
          </article>
        </DocsLayout>
      </div>
    </div>
  );
}

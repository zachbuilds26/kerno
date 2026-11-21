/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/kerno.json`.
 */
export type Kerno = {
  "address": "8fpZaDGPAryiKvi68M7ay6Vphj6x81hrADjM8YURSVJP",
  "metadata": {
    "name": "kerno",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Kerno — 15-minute BTC up/down prediction market on Solana"
  },
  "docs": [
    "Kerno — 15-minute BTC up/down prediction market on Solana.",
    "",
    "State machine: Uninitialized -> Open/Trading -> Settled(Up|Down|Push) -> Claimed",
    "Window id: `unix_ts / 900` (15-minute windows aligned to the clock).",
    "",
    "S1 core loop: initialize_config, open_window, buy, settle_window, claim,",
    "add_liquidity (seed), claim_bonus ($100 signup). S2 adds sell,",
    "remove_liquidity, collect_fees, sponsorship."
  ],
  "instructions": [
    {
      "name": "addLiquidity",
      "docs": [
        "Seed an open window's pool with USDC (1:1 LP shares in S1)."
      ],
      "discriminator": [
        181,
        157,
        89,
        67,
        143,
        182,
        52,
        72
      ],
      "accounts": [
        {
          "name": "lp",
          "writable": true,
          "signer": true
        },
        {
          "name": "config"
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.window_id",
                "account": "market"
              }
            ]
          },
          "relations": [
            "pool"
          ]
        },
        {
          "name": "pool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "poolVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "lpUsdc",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "lp"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "usdcMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "lpPosition",
          "docs": [
            "LP's share balance in THIS pool: `[b\"lp\", pool, lp]`."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  108,
                  112
                ]
              },
              {
                "kind": "account",
                "path": "pool"
              },
              {
                "kind": "account",
                "path": "lp"
              }
            ]
          }
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "associatedTokenProgram",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "buy",
      "docs": [
        "Buy UP (side=0) or DOWN (side=1) shares in the open window."
      ],
      "discriminator": [
        102,
        6,
        61,
        18,
        1,
        218,
        235,
        234
      ],
      "accounts": [
        {
          "name": "user",
          "docs": [
            "Buyer — signs and pays; may have zero SOL when gas is sponsored",
            "(the sponsor is then the transaction's fee payer, not this signer)."
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "config"
        },
        {
          "name": "market",
          "docs": [
            "The current window's market — PDA re-derived from its own window_id",
            "so a forged market account can never satisfy the seeds constraint."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.window_id",
                "account": "market"
              }
            ]
          },
          "relations": [
            "pool"
          ]
        },
        {
          "name": "pool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "poolVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "userUsdc",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "user"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "usdcMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "position",
          "docs": [
            "Created on first buy, reused afterwards."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  115,
                  105,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "user"
              }
            ]
          }
        },
        {
          "name": "usdcMint",
          "docs": [
            "Must be THE configured collateral mint."
          ]
        },
        {
          "name": "associatedTokenProgram",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "side",
          "type": "u8"
        },
        {
          "name": "amountIn",
          "type": "u64"
        }
      ]
    },
    {
      "name": "claim",
      "docs": [
        "Winner payout ($1/share) or Push refund for one position."
      ],
      "discriminator": [
        62,
        198,
        214,
        193,
        213,
        159,
        108,
        210
      ],
      "accounts": [
        {
          "name": "user",
          "docs": [
            "The position owner — the only account that can claim."
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "config"
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.window_id",
                "account": "market"
              }
            ]
          },
          "relations": [
            "pool"
          ]
        },
        {
          "name": "pool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "poolVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "position",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  115,
                  105,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "user"
              }
            ]
          }
        },
        {
          "name": "userUsdc",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "user"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "usdcMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": []
    },
    {
      "name": "claimBonus",
      "docs": [
        "One-time $100 signup USDC, paid from the BonusVault (never the pool)."
      ],
      "discriminator": [
        143,
        250,
        0,
        123,
        176,
        198,
        110,
        71
      ],
      "accounts": [
        {
          "name": "user",
          "docs": [
            "The wallet taking the bonus — pays the (tiny) rent for its claim record."
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "bonusVault",
          "docs": [
            "`[b\"bonus_vault\", config]`, authority = config PDA."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  110,
                  117,
                  115,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "config"
              }
            ]
          }
        },
        {
          "name": "userUsdc",
          "docs": [
            "The claimer's collateral account (create it first with the ATA program)."
          ],
          "writable": true
        },
        {
          "name": "bonusClaim",
          "docs": [
            "One per wallet, forever: `init` (not `init_if_needed`) makes a second",
            "claim impossible rather than merely idempotent."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  110,
                  117,
                  115
                ]
              },
              {
                "kind": "account",
                "path": "user"
              }
            ]
          }
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "initializeConfig",
      "docs": [
        "One-time platform setup: fee split, Pyth feed, USDC mint, PDAs."
      ],
      "discriminator": [
        208,
        127,
        21,
        1,
        194,
        190,
        196,
        70
      ],
      "accounts": [
        {
          "name": "authority",
          "docs": [
            "Admin — pays rent and is recorded as `config.authority`."
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "usdcMint",
          "docs": [
            "Accepted collateral — devnet Circle USDC."
          ]
        },
        {
          "name": "treasury",
          "docs": [
            "Platform fee vault: `[b\"treasury\", config]`, authority = config PDA."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  116,
                  114,
                  101,
                  97,
                  115,
                  117,
                  114,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "config"
              }
            ]
          }
        },
        {
          "name": "sponsorVault",
          "docs": [
            "Gas-sponsorship reserve: `[b\"sponsor\", config]`, authority = config PDA."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  112,
                  111,
                  110,
                  115,
                  111,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "config"
              }
            ]
          }
        },
        {
          "name": "bonusVault",
          "docs": [
            "Signup-bonus reserve: `[b\"bonus_vault\", config]`, authority = config PDA.",
            "Funded from the platform's collateral supply — deliberately NOT the",
            "AMM pool, whose `reserve` must keep backing outstanding shares."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  111,
                  110,
                  117,
                  115,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "config"
              }
            ]
          }
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "feeBps",
          "type": "u16"
        },
        {
          "name": "lpBps",
          "type": "u16"
        },
        {
          "name": "treasuryBps",
          "type": "u16"
        },
        {
          "name": "pythFeedId",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        },
        {
          "name": "pmAmmProgram",
          "type": "pubkey"
        },
        {
          "name": "gasSponsor",
          "type": "bool"
        },
        {
          "name": "bonusAmount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "openWindow",
      "docs": [
        "Permissionless crank: open the current 15-min window + capture Pyth OPEN."
      ],
      "discriminator": [
        51,
        40,
        53,
        181,
        170,
        43,
        128,
        168
      ],
      "accounts": [
        {
          "name": "crank",
          "docs": [
            "Anyone may crank — the keeper runs this on the clock, but so can you."
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "writable": true
        },
        {
          "name": "priceUpdate",
          "docs": [
            "Pyth verified price update, posted earlier in this same transaction",
            "by the Pyth receiver program. Anchor checks its owner automatically."
          ]
        },
        {
          "name": "market",
          "docs": [
            "One market per window: `[b\"market\", window_id LE]`."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "arg",
                "path": "windowId"
              }
            ]
          }
        },
        {
          "name": "pool",
          "docs": [
            "AMM pool state: `[b\"pool\", market]`."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "poolVault",
          "docs": [
            "Pool USDC vault — created empty here, funded via `add_liquidity`."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "usdcMint",
          "docs": [
            "Must be THE configured collateral mint — otherwise the pool vault",
            "would be denominated in an attacker-chosen token and the window",
            "would be untradeable (LP funds trapped until S2 withdrawals)."
          ]
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "windowId",
          "type": "u64"
        }
      ]
    },
    {
      "name": "settleWindow",
      "docs": [
        "Permissionless crank: settle after window end + capture Pyth CLOSE."
      ],
      "discriminator": [
        136,
        219,
        61,
        205,
        163,
        211,
        235,
        31
      ],
      "accounts": [
        {
          "name": "crank",
          "docs": [
            "Anyone may crank."
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "config"
        },
        {
          "name": "priceUpdate",
          "docs": [
            "Pyth verified close-price update, posted earlier in this tx."
          ]
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "arg",
                "path": "windowId"
              }
            ]
          },
          "relations": [
            "pool"
          ]
        },
        {
          "name": "pool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "poolVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "treasury",
          "docs": [
            "Platform fee vault — receives the sweep."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  116,
                  114,
                  101,
                  97,
                  115,
                  117,
                  114,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "config"
              }
            ]
          }
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "windowId",
          "type": "u64"
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "bonusClaim",
      "discriminator": [
        141,
        83,
        181,
        93,
        190,
        95,
        196,
        102
      ]
    },
    {
      "name": "config",
      "discriminator": [
        155,
        12,
        170,
        224,
        30,
        250,
        204,
        130
      ]
    },
    {
      "name": "lpPosition",
      "discriminator": [
        105,
        241,
        37,
        200,
        224,
        2,
        252,
        90
      ]
    },
    {
      "name": "market",
      "discriminator": [
        219,
        190,
        213,
        55,
        0,
        227,
        198,
        154
      ]
    },
    {
      "name": "pool",
      "discriminator": [
        241,
        154,
        109,
        4,
        17,
        177,
        109,
        188
      ]
    },
    {
      "name": "position",
      "discriminator": [
        170,
        188,
        143,
        228,
        122,
        64,
        247,
        208
      ]
    },
    {
      "name": "priceUpdateV2",
      "discriminator": [
        34,
        241,
        35,
        99,
        157,
        126,
        244,
        205
      ]
    }
  ],
  "events": [
    {
      "name": "bonusClaimed",
      "discriminator": [
        145,
        201,
        49,
        246,
        233,
        94,
        182,
        83
      ]
    },
    {
      "name": "bought",
      "discriminator": [
        193,
        56,
        215,
        24,
        156,
        76,
        42,
        104
      ]
    },
    {
      "name": "claimed",
      "discriminator": [
        217,
        192,
        123,
        72,
        108,
        150,
        248,
        33
      ]
    },
    {
      "name": "configInitialized",
      "discriminator": [
        181,
        49,
        200,
        156,
        19,
        167,
        178,
        91
      ]
    },
    {
      "name": "feesCollected",
      "discriminator": [
        233,
        23,
        117,
        225,
        107,
        178,
        254,
        8
      ]
    },
    {
      "name": "liquidityAdded",
      "discriminator": [
        154,
        26,
        221,
        108,
        238,
        64,
        217,
        161
      ]
    },
    {
      "name": "settled",
      "discriminator": [
        232,
        210,
        40,
        17,
        142,
        124,
        145,
        238
      ]
    },
    {
      "name": "windowOpened",
      "discriminator": [
        159,
        141,
        177,
        171,
        68,
        255,
        97,
        133
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "alreadyInitialized",
      "msg": "Config already initialized"
    },
    {
      "code": 6001,
      "name": "notAuthority",
      "msg": "Not the config authority"
    },
    {
      "code": 6002,
      "name": "invalidFeeSplit",
      "msg": "Fee split invalid: lp_bps + treasury_bps must be <= fee_bps <= 10000"
    },
    {
      "code": 6003,
      "name": "zeroFee",
      "msg": "Fee must be > 0"
    },
    {
      "code": 6004,
      "name": "marketNotOpen",
      "msg": "Market is not open for trading"
    },
    {
      "code": 6005,
      "name": "marketAlreadyOpen",
      "msg": "Market is already open (or already settled)"
    },
    {
      "code": 6006,
      "name": "windowNotEnded",
      "msg": "Trading window has not ended yet"
    },
    {
      "code": 6007,
      "name": "marketAlreadySettled",
      "msg": "Market already settled"
    },
    {
      "code": 6008,
      "name": "marketNotSettled",
      "msg": "Market not yet settled"
    },
    {
      "code": 6009,
      "name": "invalidWindowId",
      "msg": "window_id does not match the current clock window"
    },
    {
      "code": 6010,
      "name": "outsideTradingWindow",
      "msg": "Market is outside its tradable window"
    },
    {
      "code": 6011,
      "name": "priceTooOld",
      "msg": "Pyth price update too old"
    },
    {
      "code": 6012,
      "name": "wrongFeedId",
      "msg": "Pyth update is for the wrong feed"
    },
    {
      "code": 6013,
      "name": "closePriceTooEarly",
      "msg": "Close price was published before window end"
    },
    {
      "code": 6014,
      "name": "openPriceCaptured",
      "msg": "Open price already captured"
    },
    {
      "code": 6015,
      "name": "alreadyClaimed",
      "msg": "Position already claimed"
    },
    {
      "code": 6016,
      "name": "nothingToClaim",
      "msg": "Nothing to claim"
    },
    {
      "code": 6017,
      "name": "zeroAmount",
      "msg": "Amount must be greater than zero"
    },
    {
      "code": 6018,
      "name": "insufficientLiquidity",
      "msg": "Insufficient pool liquidity for this fill"
    },
    {
      "code": 6019,
      "name": "bonusDisabled",
      "msg": "Signup bonus is disabled or unconfigured"
    },
    {
      "code": 6020,
      "name": "overflow",
      "msg": "Arithmetic overflow"
    },
    {
      "code": 6021,
      "name": "divisionByZero",
      "msg": "Division by zero"
    },
    {
      "code": 6022,
      "name": "sponsorDisabled",
      "msg": "Gas sponsorship is disabled"
    },
    {
      "code": 6023,
      "name": "invalidSide",
      "msg": "Side must be 0 (UP) or 1 (DOWN)"
    },
    {
      "code": 6024,
      "name": "wrongMint",
      "msg": "Token mint does not match the configured USDC mint"
    },
    {
      "code": 6025,
      "name": "poolMismatch",
      "msg": "Pool does not belong to this market"
    }
  ],
  "types": [
    {
      "name": "bonusClaim",
      "docs": [
        "Proof that a wallet took the signup bonus. PDA: `[b\"bonus\", user]`.",
        "",
        "The PDA is created with `init` (not `init_if_needed`), so a wallet can",
        "claim exactly once — forever, and across every market."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "user",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "claimedAt",
            "docs": [
              "When it was claimed (unix seconds)."
            ],
            "type": "i64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "bonusClaimed",
      "docs": [
        "A wallet took the one-time signup bonus ($100 by default)."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "user",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "claimedAt",
            "type": "i64"
          },
          {
            "name": "totalClaims",
            "docs": [
              "Running total of wallets that have claimed."
            ],
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "bought",
      "docs": [
        "A fill: user bought `shares` of `side` for `amount_in` USDC base units",
        "(fee already split: `fee_total` = `lp_fee` + `treasury_fee`)."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "windowId",
            "type": "u64"
          },
          {
            "name": "user",
            "type": "pubkey"
          },
          {
            "name": "side",
            "docs": [
              "0 = UP, 1 = DOWN (mirrors the `side` arg)."
            ],
            "type": "u8"
          },
          {
            "name": "amountIn",
            "docs": [
              "USDC base units paid by the user (post-fee share proceeds go to pool)."
            ],
            "type": "u64"
          },
          {
            "name": "shares",
            "docs": [
              "Shares credited to the position."
            ],
            "type": "u64"
          },
          {
            "name": "feeTotal",
            "docs": [
              "Total fee taken (bps applied), before the LP/treasury split."
            ],
            "type": "u64"
          },
          {
            "name": "lpFee",
            "type": "u64"
          },
          {
            "name": "treasuryFee",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "claimed",
      "docs": [
        "A user claimed their payout (or push refund)."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "windowId",
            "type": "u64"
          },
          {
            "name": "user",
            "type": "pubkey"
          },
          {
            "name": "outcome",
            "type": {
              "defined": {
                "name": "outcome"
              }
            }
          },
          {
            "name": "payout",
            "type": "u64"
          },
          {
            "name": "upShares",
            "type": "u64"
          },
          {
            "name": "downShares",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "config",
      "docs": [
        "One-time platform configuration. PDA: `[b\"config\"]`."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "authority",
            "docs": [
              "Admin pubkey — sole signer for admin instructions."
            ],
            "type": "pubkey"
          },
          {
            "name": "usdcMint",
            "docs": [
              "Accepted collateral (devnet Circle USDC)."
            ],
            "type": "pubkey"
          },
          {
            "name": "pythFeedId",
            "docs": [
              "Pyth BTC/USD feed id (32 bytes) — the ONLY feed this program trusts."
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "pmAmmProgram",
            "docs": [
              "pm-AMM program (PREDICTSpark) — used by the P1 adapter; zeroed until wired."
            ],
            "type": "pubkey"
          },
          {
            "name": "feeBps",
            "docs": [
              "Total fee in bps taken from every fill (100 = 1%)."
            ],
            "type": "u16"
          },
          {
            "name": "lpBps",
            "docs": [
              "Slice of the fee (in bps of notional) that stays in the pool for LPs."
            ],
            "type": "u16"
          },
          {
            "name": "treasuryBps",
            "docs": [
              "Slice of the fee (in bps of notional) sent to the Treasury."
            ],
            "type": "u16"
          },
          {
            "name": "gasSponsor",
            "docs": [
              "When false, the sponsor will not co-sign user transactions."
            ],
            "type": "bool"
          },
          {
            "name": "bonusAmount",
            "docs": [
              "USDC a fresh wallet can claim once from the BonusVault ($100)."
            ],
            "type": "u64"
          },
          {
            "name": "bonusEnabled",
            "docs": [
              "Master switch for the signup bonus (admin can freeze it)."
            ],
            "type": "bool"
          },
          {
            "name": "bonusClaimed",
            "docs": [
              "Wallets that have claimed — UI stats + a rough sybil cost signal."
            ],
            "type": "u64"
          },
          {
            "name": "bump",
            "docs": [
              "PDA bumps — cached so every instruction derives with one `invoke` call."
            ],
            "type": "u8"
          },
          {
            "name": "treasuryBump",
            "type": "u8"
          },
          {
            "name": "sponsorBump",
            "type": "u8"
          },
          {
            "name": "bonusVaultBump",
            "type": "u8"
          },
          {
            "name": "windowsOpened",
            "docs": [
              "Number of windows opened through this config (stats for the UI)."
            ],
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "configInitialized",
      "docs": [
        "Config initialized (one-time)."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "authority",
            "type": "pubkey"
          },
          {
            "name": "usdcMint",
            "type": "pubkey"
          },
          {
            "name": "pythFeedId",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "feeBps",
            "type": "u16"
          },
          {
            "name": "lpBps",
            "type": "u16"
          },
          {
            "name": "treasuryBps",
            "type": "u16"
          }
        ]
      }
    },
    {
      "name": "feesCollected",
      "docs": [
        "Treasury sweep (admin, P1)."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "to",
            "type": "pubkey"
          },
          {
            "name": "authority",
            "type": "pubkey"
          }
        ]
      }
    },
    {
      "name": "liquidityAdded",
      "docs": [
        "An LP seeded an open window's pool."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "windowId",
            "type": "u64"
          },
          {
            "name": "lp",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "poolReserve",
            "type": "u64"
          },
          {
            "name": "lpShares",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "lpPosition",
      "docs": [
        "A user's LP share balance in one pool. PDA: `[b\"lp\", pool, user]`.",
        "",
        "Shares are bearer-style on the Pool account alone, so each depositor",
        "gets their own PDA — `remove_liquidity` (S2) debits exactly this."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "pool",
            "docs": [
              "The pool these shares belong to."
            ],
            "type": "pubkey"
          },
          {
            "name": "user",
            "docs": [
              "The owner of the shares."
            ],
            "type": "pubkey"
          },
          {
            "name": "shares",
            "docs": [
              "LP shares held (1:1 with USDC deposited at S1; P1 adds fee accrual)."
            ],
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "market",
      "docs": [
        "One 15-minute BTC up/down market. PDA: `[b\"market\", window_id LE]`."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "windowId",
            "docs": [
              "`unix_ts / 900` at window start — globally predictable."
            ],
            "type": "u64"
          },
          {
            "name": "windowStart",
            "docs": [
              "`window_id * 900` — the exact window open time (unix seconds)."
            ],
            "type": "i64"
          },
          {
            "name": "windowEnd",
            "docs": [
              "`window_start + 900`."
            ],
            "type": "i64"
          },
          {
            "name": "status",
            "type": {
              "defined": {
                "name": "marketStatus"
              }
            }
          },
          {
            "name": "outcome",
            "type": {
              "defined": {
                "name": "outcome"
              }
            }
          },
          {
            "name": "openPrice",
            "docs": [
              "Pyth BTC/USD price at window open (mantissa)."
            ],
            "type": "i64"
          },
          {
            "name": "openExp",
            "docs": [
              "Pyth exponent for `open_price` (e.g. -8)."
            ],
            "type": "i32"
          },
          {
            "name": "openPublishTime",
            "docs": [
              "Pyth publish time of the open update."
            ],
            "type": "i64"
          },
          {
            "name": "closePrice",
            "docs": [
              "Pyth BTC/USD price at window close (mantissa)."
            ],
            "type": "i64"
          },
          {
            "name": "closeExp",
            "type": "i32"
          },
          {
            "name": "closePublishTime",
            "type": "i64"
          },
          {
            "name": "upShares",
            "docs": [
              "Total UP shares minted (each costs USDC through the AMM)."
            ],
            "type": "u64"
          },
          {
            "name": "downShares",
            "docs": [
              "Total DOWN shares minted."
            ],
            "type": "u64"
          },
          {
            "name": "upCost",
            "docs": [
              "Total USDC paid in for UP shares (used for push refunds / stats)."
            ],
            "type": "u64"
          },
          {
            "name": "downCost",
            "docs": [
              "Total USDC paid in for DOWN shares."
            ],
            "type": "u64"
          },
          {
            "name": "bump",
            "docs": [
              "PDA bump for this market account."
            ],
            "type": "u8"
          },
          {
            "name": "poolBump",
            "docs": [
              "PDA bump for `[b\"pool\", market]`."
            ],
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "marketStatus",
      "docs": [
        "Lifecycle of a single 15-minute market. One-way transitions only."
      ],
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "uninitialized"
          },
          {
            "name": "open"
          },
          {
            "name": "settled"
          }
        ]
      }
    },
    {
      "name": "outcome",
      "docs": [
        "Settlement outcome."
      ],
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "pending"
          },
          {
            "name": "up"
          },
          {
            "name": "down"
          },
          {
            "name": "push"
          }
        ]
      }
    },
    {
      "name": "pool",
      "docs": [
        "AMM pool backing one market. PDA: `[b\"pool\", market.key()]`.",
        "",
        "P0 uses the FPMM (fixed-product) adapter; all USDC lives in the pool's",
        "token vault (`[b\"pool_vault\", market]`, authority = this PDA).",
        "",
        "**Solvency invariant** (maintained by `amm/fpmm.rs`):",
        "* while the market is open: `reserve >= max(up_cost + down_cost,",
        "up_shares, down_shares)` — a Push refunds every stake, and either side's",
        "`$1/share` is always coverable;",
        "* after a decisive settle: `reserve >= max(up_cost + down_cost,",
        "winning_shares)` — the losing side's shares are worthless from then on,",
        "so only the refund floor and the winner's payout must stay covered.",
        "",
        "The treasury fee slice is swept at settlement capped at",
        "`reserve − max(up_cost + down_cost, winning_shares)` so the post-settle",
        "invariant survives the sweep."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "docs": [
              "The market this pool belongs to."
            ],
            "type": "pubkey"
          },
          {
            "name": "reserve",
            "docs": [
              "USDC held for payouts (matches the vault balance exactly)."
            ],
            "type": "u64"
          },
          {
            "name": "lpShares",
            "docs": [
              "LP share supply (1:1 with deposited USDC; P1 adds fee accounting)."
            ],
            "type": "u64"
          },
          {
            "name": "lpFeesAccrued",
            "docs": [
              "Cumulative 50bps LP fee slice accrued (stays in `reserve`)."
            ],
            "type": "u64"
          },
          {
            "name": "pendingTreasuryFees",
            "docs": [
              "50bps treasury slice of every fill, held here until settlement.",
              "Swept to the Treasury on a decisive outcome; absorbed by the pool",
              "on a Push so refunds are always whole."
            ],
            "type": "u64"
          },
          {
            "name": "paidOut",
            "docs": [
              "Total USDC paid out to claimers so far — used by `remove_liquidity`",
              "(S2) to keep withdrawals behind the outstanding payout obligation."
            ],
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "position",
      "docs": [
        "A user's stake in one market. PDA: `[b\"position\", market, user]`."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "docs": [
              "The market this position belongs to (validates PDA linkage)."
            ],
            "type": "pubkey"
          },
          {
            "name": "user",
            "docs": [
              "The owner — the only account that can claim."
            ],
            "type": "pubkey"
          },
          {
            "name": "upShares",
            "type": "u64"
          },
          {
            "name": "downShares",
            "type": "u64"
          },
          {
            "name": "upCost",
            "docs": [
              "USDC actually paid for those shares (push refunds this)."
            ],
            "type": "u64"
          },
          {
            "name": "downCost",
            "type": "u64"
          },
          {
            "name": "claimed",
            "docs": [
              "Set BEFORE payout transfer (checks-effects-interactions) — claim is one-shot."
            ],
            "type": "bool"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "priceFeedMessage",
      "repr": {
        "kind": "c"
      },
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "feedId",
            "docs": [
              "`FeedId` but avoid the type alias because of compatibility issues with Anchor's `idl-build` feature."
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "price",
            "type": "i64"
          },
          {
            "name": "conf",
            "type": "u64"
          },
          {
            "name": "exponent",
            "type": "i32"
          },
          {
            "name": "publishTime",
            "docs": [
              "The timestamp of this price update in seconds"
            ],
            "type": "i64"
          },
          {
            "name": "prevPublishTime",
            "docs": [
              "The timestamp of the previous price update. This field is intended to allow users to",
              "identify the single unique price update for any moment in time:",
              "for any time t, the unique update is the one such that prev_publish_time < t <= publish_time.",
              "",
              "Note that there may not be such an update while we are migrating to the new message-sending logic,",
              "as some price updates on pythnet may not be sent to other chains (because the message-sending",
              "logic may not have triggered). We can solve this problem by making the message-sending mandatory",
              "(which we can do once publishers have migrated over).",
              "",
              "Additionally, this field may be equal to publish_time if the message is sent on a slot where",
              "where the aggregation was unsuccesful. This problem will go away once all publishers have",
              "migrated over to a recent version of pyth-agent."
            ],
            "type": "i64"
          },
          {
            "name": "emaPrice",
            "type": "i64"
          },
          {
            "name": "emaConf",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "priceUpdateV2",
      "docs": [
        "A price update account. This account is used by the Pyth Receiver program to store a verified price update from a Pyth price feed.",
        "It contains:",
        "- `write_authority`: The write authority for this account. This authority can close this account to reclaim rent or update the account to contain a different price update.",
        "- `verification_level`: The [`VerificationLevel`] of this price update. This represents how many Wormhole guardian signatures have been verified for this price update.",
        "- `price_message`: The actual price update.",
        "- `posted_slot`: The slot at which this price update was posted."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "writeAuthority",
            "type": "pubkey"
          },
          {
            "name": "verificationLevel",
            "type": {
              "defined": {
                "name": "verificationLevel"
              }
            }
          },
          {
            "name": "priceMessage",
            "type": {
              "defined": {
                "name": "priceFeedMessage"
              }
            }
          },
          {
            "name": "postedSlot",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "settled",
      "docs": [
        "Window settled with an outcome; Pyth CLOSE price captured."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "windowId",
            "type": "u64"
          },
          {
            "name": "outcome",
            "type": {
              "defined": {
                "name": "outcome"
              }
            }
          },
          {
            "name": "closePrice",
            "type": "i64"
          },
          {
            "name": "closeExp",
            "type": "i32"
          },
          {
            "name": "closePublishTime",
            "type": "i64"
          },
          {
            "name": "openPrice",
            "type": "i64"
          },
          {
            "name": "openExp",
            "type": "i32"
          },
          {
            "name": "crank",
            "type": "pubkey"
          }
        ]
      }
    },
    {
      "name": "verificationLevel",
      "docs": [
        "Pyth price updates are bridged to all blockchains via Wormhole.",
        "Using the price updates on another chain requires verifying the signatures of the Wormhole guardians.",
        "The usual process is to check the signatures for two thirds of the total number of guardians, but this can be cumbersome on Solana because of the transaction size limits,",
        "so we also allow for partial verification.",
        "",
        "This enum represents how much a price update has been verified:",
        "- If `Full`, we have verified the signatures for two thirds of the current guardians.",
        "- If `Partial`, only `num_signatures` guardian signatures have been checked.",
        "",
        "# Warning",
        "Using partially verified price updates is dangerous, as it lowers the threshold of guardians that need to collude to produce a malicious price update."
      ],
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "partial",
            "fields": [
              {
                "name": "numSignatures",
                "type": "u8"
              }
            ]
          },
          {
            "name": "full"
          }
        ]
      }
    },
    {
      "name": "windowOpened",
      "docs": [
        "A new 15-minute window opened; Pyth OPEN price captured."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "windowId",
            "type": "u64"
          },
          {
            "name": "windowStart",
            "type": "i64"
          },
          {
            "name": "windowEnd",
            "type": "i64"
          },
          {
            "name": "openPrice",
            "type": "i64"
          },
          {
            "name": "openExp",
            "type": "i32"
          },
          {
            "name": "openPublishTime",
            "type": "i64"
          },
          {
            "name": "crank",
            "docs": [
              "Who cranked it (permissionless)."
            ],
            "type": "pubkey"
          }
        ]
      }
    }
  ]
};

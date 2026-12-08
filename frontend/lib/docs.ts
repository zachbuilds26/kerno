// Shared table of contents for the docs page. Kept plain so both the server
// page and the client-side navigation can import it without a bundle cost.

export type DocsLink = { id: string; label: string };
export type DocsGroup = { title: string; links: DocsLink[] };

export const DOCS_GROUPS: DocsGroup[] = [
  {
    title: "Start here",
    links: [
      { id: "overview", label: "What Kerno is" },
      { id: "how-it-works", label: "How it works" },
      { id: "round-lifecycle", label: "Round lifecycle" },
    ],
  },
  {
    title: "Your money",
    links: [
      { id: "wallets-gas", label: "Wallets and gas" },
      { id: "welcome", label: "Your first $100" },
      { id: "positions-claims", label: "Positions and claims" },
    ],
  },
  {
    title: "Trading",
    links: [
      { id: "trading", label: "Higher or Lower" },
      { id: "pricing", label: "Pricing and shares" },
      { id: "payouts-fees", label: "Payouts and fees" },
      { id: "push", label: "Push rounds" },
    ],
  },
  {
    title: "Protocol",
    links: [
      { id: "settlement", label: "Settlement and oracle" },
      { id: "security", label: "Security" },
      { id: "contracts", label: "Contracts" },
    ],
  },
  {
    title: "Reference",
    links: [
      { id: "faq", label: "FAQ" },
      { id: "risks", label: "Risks" },
      { id: "glossary", label: "Glossary" },
    ],
  },
];

export const DOCS_TOC: DocsLink[] = [
  { id: "overview", label: "What Kerno is" },
  { id: "how-it-works", label: "How it works" },
  { id: "round-lifecycle", label: "Round lifecycle" },
  { id: "wallets-gas", label: "Wallets and gas" },
  { id: "welcome", label: "Your first $100" },
  { id: "positions-claims", label: "Positions and claims" },
  { id: "trading", label: "Higher or Lower" },
  { id: "pricing", label: "Pricing and shares" },
  { id: "payouts-fees", label: "Payouts and fees" },
  { id: "push", label: "Push rounds" },
  { id: "settlement", label: "Settlement and oracle" },
  { id: "security", label: "Security" },
  { id: "contracts", label: "Contracts" },
  { id: "faq", label: "FAQ" },
  { id: "risks", label: "Risks" },
  { id: "glossary", label: "Glossary" },
];

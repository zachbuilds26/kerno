"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowRight, ArrowUpDown, BadgeCheck, Check, Gift, X } from "lucide-react";

const KEY = "kerno.onboarded.v1";

const SLIDES = [
  {
    icon: Gift,
    title: "Welcome to Kerno",
    body: "Fifteen-minute Bitcoin markets on Solana. New wallets start with $100 USDC and a little SOL on us.",
    cta: "How it works",
  },
  {
    icon: ArrowUpDown,
    title: "Pick a side",
    body: "Every round opens a fresh Bitcoin window. Call Higher or Lower, set your amount, and confirm before the clock hits zero.",
    cta: "Next",
  },
  {
    icon: BadgeCheck,
    title: "Settle and claim",
    body: "The Pyth close settles each round. Winners claim straight from Positions, and your wallet keeps custody the whole time.",
    cta: "Start predicting",
  },
];

/** First-visit walkthrough: three short slides, remembered on the device. */
export default function WelcomeBonus() {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    try {
      if (!localStorage.getItem(KEY)) setOpen(true);
    } catch {
      /* storage can be blocked; just skip the walkthrough */
    }
  }, []);

  const close = useCallback(() => {
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      /* ignore */
    }
    setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  // The landing and docs pages have their own introduction: don't interrupt
  // them, and don't mark the walkthrough as seen either.
  if (!open || pathname === "/" || pathname.startsWith("/docs")) return null;
  const slide = SLIDES[step];
  const Icon = slide.icon;

  return (
    <div
      className="onboard"
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to Kerno"
    >
      <div className="onboard-card">
        <button
          type="button"
          className="onboard-x"
          aria-label="Close"
          onClick={close}
        >
          <X size={18} />
        </button>

        <span className="onboard-logo">
          <Icon size={34} strokeWidth={1.8} />
        </span>
        <span className="onboard-kicker">KERNO · SOLANA DEVNET</span>
        <h2>{slide.title}</h2>
        <p>{slide.body}</p>

        <div className="onboard-visual" aria-hidden="true">
          {step === 0 && (
            <>
              <span className="onboard-gift">
                $100 <small>USDC welcome gift</small>
              </span>
              <span className="onboard-gift sol">
                + SOL <small>for fees</small>
              </span>
            </>
          )}
          {step === 1 && (
            <div className="onboard-sides">
              <span className="up">Higher 52¢</span>
              <span className="down">Lower 48¢</span>
            </div>
          )}
          {step === 2 && (
            <div className="onboard-settled">
              <span className="ok">
                <Check size={12} strokeWidth={3} />
              </span>
              Round settled on-chain
              <b>Claim in Positions</b>
            </div>
          )}
        </div>

        <button
          type="button"
          className="onboard-cta"
          onClick={() => {
            if (step < SLIDES.length - 1) {
              setStep(step + 1);
              return;
            }
            close();
            router.push("/markets");
          }}
        >
          {slide.cta} <ArrowRight size={16} strokeWidth={2.6} />
        </button>

        <div className="onboard-dots">
          {SLIDES.map((_, i) => (
            <button
              key={i}
              type="button"
              className={i === step ? "on" : ""}
              aria-label={`Slide ${i + 1}`}
              onClick={() => setStep(i)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

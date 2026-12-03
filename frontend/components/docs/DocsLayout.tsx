"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronDown, List } from "lucide-react";
import { DOCS_GROUPS, DOCS_TOC } from "@/lib/docs";

const FLAT_LINKS = DOCS_GROUPS.flatMap((group) => group.links);

/** Sidebar, mobile jump menu and right-hand "on this page" rail. */
export default function DocsLayout({ children }: { children: React.ReactNode }) {
  const [active, setActive] = useState("overview");
  const jumpRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const sections = Array.from(
      document.querySelectorAll<HTMLElement>("[data-docs-section]"),
    );
    if (!sections.length) return;

    const fromHash = window.location.hash.replace("#", "");
    if (fromHash) setActive(fromHash);

    let frame = 0;
    const read = () => {
      frame = 0;
      let current = sections[0].id;
      for (const section of sections) {
        if (section.getBoundingClientRect().top <= 130) current = section.id;
      }
      setActive((prev) => (prev === current ? prev : current));
    };
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(read);
    };

    read();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const closeJump = () => {
    if (jumpRef.current) jumpRef.current.open = false;
  };

  return (
    <>
      <details className="docs-jump" ref={jumpRef}>
        <summary>
          <List size={14} strokeWidth={2.4} />
          Jump to a section
          <ChevronDown className="chev" size={15} strokeWidth={2.4} />
        </summary>
        <nav aria-label="Documentation sections">
          {FLAT_LINKS.map((link) => (
            <a
              key={link.id}
              href={`#${link.id}`}
              className={active === link.id ? "on" : ""}
              onClick={closeJump}
            >
              {link.label}
            </a>
          ))}
        </nav>
      </details>

      <div className="docs-layout">
        <aside className="docs-side" aria-label="Documentation contents">
          <div className="docs-side-head">
            <span className="dot" aria-hidden="true" />
            Kerno docs
            <span>Devnet</span>
          </div>

          <nav>
            {DOCS_GROUPS.map((group) => (
              <div className="docs-nav-group" key={group.title}>
                <span className="docs-nav-title">{group.title}</span>
                {group.links.map((link) => (
                  <a
                    key={link.id}
                    href={`#${link.id}`}
                    className={`docs-side-link${active === link.id ? " on" : ""}`}
                    aria-current={active === link.id ? "location" : undefined}
                    onClick={() => setActive(link.id)}
                  >
                    {link.label}
                  </a>
                ))}
              </div>
            ))}
          </nav>

          <div className="docs-side-card">
            <span className="flag">Live on devnet</span>
            <b>Bitcoin · 15-minute round</b>
            <Link href="/markets">
              Open the market <ArrowUpRight size={12} strokeWidth={2.4} />
            </Link>
          </div>
        </aside>

        <div className="docs-main">{children}</div>

        <aside className="docs-toc" aria-label="On this page">
          <span className="docs-toc-title">On this page</span>
          <nav>
            {DOCS_TOC.map((link) => (
              <a
                key={link.id}
                href={`#${link.id}`}
                className={active === link.id ? "on" : ""}
                onClick={() => setActive(link.id)}
              >
                {link.label}
              </a>
            ))}
          </nav>
          <div className="docs-toc-foot">
            <a href="#risks">Read the risks first</a>
          </div>
        </aside>
      </div>
    </>
  );
}

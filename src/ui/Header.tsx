import type { ReactNode } from "react";
import { Logo } from "./Logo";

export type NavPage = "new session" | "learned" | "settings";

const NAV: { page: NavPage; label: string }[] = [
  { page: "new session", label: "New session" },
  { page: "learned", label: "What it learned" },
  { page: "settings", label: "Settings" },
];

interface Props {
  onHome: () => void;
  children?: ReactNode; // whatever sits on the right
}

export function Header({ onHome, children }: Props) {
  return (
    <header className="header">
      <button type="button" className="brand" aria-label="Odevah" onClick={onHome}>
        <Logo size={58} />
        <span className="brand-name">devah</span>
      </button>
      {children}
    </header>
  );
}

export function Nav({ current, onGo }: { current?: NavPage; onGo: (page: NavPage) => void }) {
  return (
    <nav className="nav">
      {NAV.map(({ page, label }) => (
        <button
          key={page}
          type="button"
          className="nav-link"
          aria-current={page === current ? "page" : undefined}
          onClick={() => onGo(page)}
        >
          {label}
        </button>
      ))}
    </nav>
  );
}

export function SetupStep({ step }: { step: number }) {
  return <span className="setup-step">Step {step} of 5</span>;
}

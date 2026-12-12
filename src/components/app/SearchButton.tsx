import Link from "next/link";

/** Round search button for screen headers (search lives here, not in the tab bar). */
export function SearchButton() {
  return (
    <Link href="/app/search" aria-label="Search games, teams and bettors" className="press flex h-11 w-11 items-center justify-center rounded-full bg-surface text-ink">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden>
        <path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm9 16-4-4" />
      </svg>
    </Link>
  );
}

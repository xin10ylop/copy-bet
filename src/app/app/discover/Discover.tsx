"use client";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getJson, peek, remember } from "@/lib/client/api";
import { LoadError } from "@/components/ui/LoadError";
import { Delayed } from "@/components/ui/Delayed";
import { haptic } from "@/lib/client/feel";
import { AnimatePresence, motion } from "motion/react";
import clsx from "clsx";
import Link from "next/link";
import { BettorCard, BettorCardSkeleton, type BettorRowData } from "@/components/app/BettorCard";
import { FilterPanel, useMatchCount } from "@/components/app/FilterPanel";
import { Onboarding } from "@/components/app/Onboarding";
import { Sheet } from "@/components/ui/Sheet";
import { Segmented } from "@/components/ui/Segmented";
import { Button } from "@/components/ui/Button";
import { SportIcon } from "@/components/SportIcon";
import { LogoMark } from "@/components/Logo";
import { SearchButton } from "@/components/app/SearchButton";
import { useMe } from "@/components/app/MeProvider";
import { SPORTS, sportLabel, type SportKey } from "@/lib/sports";
import { type BettorFilter, SORTS, TIMEFRAMES, activeRuleCount, describeFilter, emptyFilter, filterToParams, paramsToFilter } from "@/lib/filters";

const PAGE = 20;

export function Discover() {
  const sp = useSearchParams();
  const filter = useMemo(() => paramsToFilter(sp), [sp]);
  const key = filterToParams(filter).toString();
  // The loaded list (all "Show more" pages included) is remembered per filter, so coming back from a
  // profile shows it instantly at the same length and scroll position; it then refreshes quietly.
  const memo = `list:${key}`;
  const [list, setList] = useState<{ key: string; rows: BettorRowData[]; total: number; instant?: boolean } | null>(() => {
    const c = peek<{ rows: BettorRowData[]; total: number }>(memo);
    return c ? { key, ...c.data, instant: true } : null;
  });
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [sheet, setSheet] = useState<null | "filter" | "sort">(null);
  const [draft, setDraft] = useState<BettorFilter>(filter);
  const { me } = useMe();
  // While a new filter loads, the previous list stays on screen (dimmed) instead of blanking to skeletons.
  const pending = !!list && list.key !== key;
  const rows = list ? list.rows : null;
  const total = list ? list.total : 0;

  // Same page, new view: update the URL in place (no trip to the server, nothing reloads).
  const apply = useCallback((f: BettorFilter) => {
    const q = filterToParams(f).toString();
    history.replaceState(null, "", `/app/discover${q ? `?${q}` : ""}`);
  }, []);

  useEffect(() => {
    const cached = peek<{ rows: BettorRowData[]; total: number }>(memo);
    /* eslint-disable react-hooks/set-state-in-effect -- show the remembered list (or skeletons) for the new filter */
    setError(null);
    setMoreFailed(false);
    if (cached) setList({ key, ...cached.data, instant: true });
    /* eslint-enable react-hooks/set-state-in-effect */
    if (cached && cached.age < 60_000 && attempt === 0) return;
    let cancelled = false;
    getJson<{ rows: BettorRowData[]; total: number }>(`/api/bettors?limit=${PAGE}&${key}`)
      .then((d) => {
        if (cancelled) return;
        // keep the extra pages someone already scrolled through when the list was remembered recently
        const keep = cached && cached.data.rows.length > PAGE && cached.age < 10 * 60_000;
        const next = keep ? { rows: [...d.rows, ...cached.data.rows.slice(d.rows.length)], total: d.total } : d;
        remember(memo, next);
        setList((cur) => ({ key, ...next, instant: cur?.key === key && cur.instant }));
      })
      .catch((e: Error) => !cancelled && !cached && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [key, memo, attempt]);

  // With the list on screen, quietly load the other timeframes' first page so switching is instant.
  const ready = !!list && list.key === key;
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      for (const tf of TIMEFRAMES) {
        if (tf.key === filter.timeframe) continue;
        const k = filterToParams({ ...filter, timeframe: tf.key }).toString();
        if (peek(`list:${k}`)) continue;
        getJson<{ rows: BettorRowData[]; total: number }>(`/api/bettors?limit=${PAGE}&${k}`, { retries: 0 })
          .then((d) => !peek(`list:${k}`) && remember(`list:${k}`, d))
          .catch(() => {});
      }
    }, 400);
    return () => clearTimeout(t);
  }, [ready, filter]);

  const more = async () => {
    if (!rows) return;
    setLoadingMore(true);
    setMoreFailed(false);
    try {
      const d = await getJson<{ rows: BettorRowData[]; total: number }>(`/api/bettors?limit=${PAGE}&offset=${rows.length}&${key}`);
      const seen = new Set(rows.map((r) => r.address));
      const next = { rows: [...rows, ...d.rows.filter((r) => !seen.has(r.address))], total: d.total };
      remember(memo, next);
      setList({ key, ...next });
    } catch {
      setMoreFailed(true);
    } finally {
      setLoadingMore(false);
    }
  };

  const toggleSport = (k: SportKey | null) => apply({ ...filter, sports: k === null ? [] : filter.sports.includes(k) ? filter.sports.filter((x) => x !== k) : [...filter.sports, k] });
  const rules = activeRuleCount(filter) - (filter.sports.length ? 1 : 0);
  const chips = describeFilter({ ...filter, sports: [] }, sportLabel);
  const title = filter.sports.length === 1 ? `${sportLabel(filter.sports[0])} bettors` : filter.sports.length ? "Your sports" : "Top sports bettors";
  // Opened on a sport (e.g. from the landing page): bring its chip into view instead of leaving it off-screen.
  const chipRow = useRef<HTMLDivElement>(null);
  const firstSport = filter.sports[0];
  useEffect(() => {
    const row = chipRow.current;
    const on = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!row || !on || !firstSport) return;
    const r = row.getBoundingClientRect();
    const c = on.getBoundingClientRect();
    row.scrollTo({ left: Math.max(0, row.scrollLeft + c.left - r.left - r.width / 2 + c.width / 2), behavior: "instant" as ScrollBehavior });
  }, [firstSport]);
  const profileHref = (address: string) => `/app/bettor/${address}${key ? `?${key}` : ""}`;

  return (
    <div>
      <Onboarding presetSport={filter.sports.length === 1 ? filter.sports[0] : null} onDone={({ sport, timing }) => apply({ ...filter, sports: sport ? [sport] : filter.sports, timing, timeframe: "30d", sort: "profit" })} />

      <header className="flex items-center justify-between pt-2">
        <Link href="/" aria-label="CopyBet home" className="press flex h-11 min-w-11 items-center">
          <LogoMark size={36} follow />
        </Link>
        <div className="flex items-center gap-2">
          {me && me.follows.length > 0 && (
            <Link href="/app/portfolio" className="press flex h-10 items-center gap-2 rounded-full bg-surface px-4 text-[14px] font-semibold text-ink">
              <span className="h-2 w-2 rounded-full bg-win" />
              Following {me.follows.length}
            </Link>
          )}
          <SearchButton />
        </div>
      </header>

      <motion.h1 key={title} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }} className="display mt-6 text-[40px] sm:text-[48px]">
        {title}
      </motion.h1>
      <p className="mt-2 text-[16px] text-ink-2">Real results on settled Polymarket bets, 30+ bets each · {filter.timeframe === "all" ? "all time" : `last ${TIMEFRAMES.find((t) => t.key === filter.timeframe)?.long}`}.</p>

      {/* Sport chips */}
      <div ref={chipRow} className="no-scrollbar -mx-4 mt-5 flex gap-2 overflow-x-auto px-4 sm:-mx-6 sm:px-6">
        <SportPill on={!filter.sports.length} onClick={() => toggleSport(null)} label="All" />
        {SPORTS.map((s) => (
          <SportPill key={s.key} on={filter.sports.includes(s.key)} onClick={() => toggleSport(s.key)} label={s.label} sport={s.key} />
        ))}
      </div>

      {/* Timeframe + sort + filter */}
      <div className="sticky top-0 z-20 -mx-4 mt-3 flex items-center gap-2 bg-bg/95 px-4 py-2 sm:-mx-6 sm:px-6">
        <Segmented size="sm" value={filter.timeframe} onChange={(tf) => apply({ ...filter, timeframe: tf })} options={TIMEFRAMES.map((t) => ({ key: t.key, label: t.label }))} />
        <div className="flex-1" />
        <button onClick={() => setSheet("sort")} className="press flex h-10 min-w-0 items-center gap-1.5 rounded-full bg-surface px-3.5 text-[14px] font-semibold">
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
            <path d="M5 3v10M5 13l-2.5-2.5M5 13l2.5-2.5M11 13V3M11 3 8.5 5.5M11 3l2.5 2.5" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="truncate">{SORTS.find((s) => s.key === filter.sort)?.label}</span>
        </button>
        <button
          onClick={() => {
            setDraft(filter);
            setSheet("filter");
          }}
          className={clsx("press relative flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[14px] font-semibold", rules ? "bg-ink text-bg" : "bg-surface")}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
            <path d="M2 4h12M4.5 8h7M7 12h2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          <span className="max-[374px]:sr-only">Filter</span>
          {rules ? <span>{rules}</span> : null}
        </button>
      </div>

      <AnimatePresence initial={false}>
        {chips.length > 0 && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-1.5 pt-1 pb-2">
              {chips.map((c) => (
                <span key={c} className="rounded-full bg-brand-soft px-3 py-1 text-[13px] font-semibold text-brand-ink">
                  {c}
                </span>
              ))}
              <button onClick={() => apply({ ...emptyFilter(), sports: filter.sports, timeframe: filter.timeframe, sort: filter.sort })} className="px-2 text-[13px] font-semibold text-ink-3">
                Clear
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="mt-2 space-y-2.5">
        {(rows === null || pending) && error ? (
          <LoadError message={error} onRetry={() => setAttempt((a) => a + 1)} />
        ) : rows === null ? (
          <Delayed>
            <div className="space-y-2.5">
              {Array.from({ length: 5 }, (_, i) => (
                <BettorCardSkeleton key={i} />
              ))}
            </div>
          </Delayed>
        ) : rows.length === 0 ? (
          <Empty onReset={() => apply(emptyFilter())} />
        ) : (
          <div aria-busy={pending} className={clsx("space-y-2.5 transition-opacity duration-200", pending && "pointer-events-none opacity-60")}>
            {rows.map((b, i) => <BettorCard key={b.address} b={b} rank={i + 1} index={list?.instant ? -1 : i % PAGE} href={profileHref(b.address)} />)}
          </div>
        )}
      </div>

      {rows && !pending && rows.length < total && (moreFailed ? (
        <LoadError compact message="" onRetry={more} />
      ) : (
        <Button variant="soft" className="mt-4 w-full" onClick={more} disabled={loadingMore}>
          {loadingMore ? "Loading…" : `Show more (${total - rows.length} left)`}
        </Button>
      ))}

      <Sheet open={sheet === "sort"} onClose={() => setSheet(null)} title="Sort by">
        <div className="space-y-2 pb-2">
          {SORTS.map((s) => (
            <button
              key={s.key}
              onClick={() => {
                apply({ ...filter, sort: s.key });
                setSheet(null);
              }}
              className={clsx("press flex h-14 w-full items-center justify-between rounded-[20px] px-5 text-[17px] font-semibold", filter.sort === s.key ? "bg-ink text-bg" : "bg-surface")}
            >
              {s.label}
              {filter.sort === s.key && <span>✓</span>}
            </button>
          ))}
        </div>
      </Sheet>

      <FilterSheet open={sheet === "filter"} draft={draft} setDraft={setDraft} onClose={() => setSheet(null)} onApply={() => (apply(draft), setSheet(null))} />
    </div>
  );
}

function FilterSheet({ open, draft, setDraft, onClose, onApply }: { open: boolean; draft: BettorFilter; setDraft: (f: BettorFilter) => void; onClose: () => void; onApply: () => void }) {
  const n = useMatchCount(draft);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={
        <div className="flex items-center justify-between">
          Filter
          <button onClick={() => setDraft({ ...emptyFilter(), sort: draft.sort })} className="text-[15px] font-semibold text-brand-ink">
            Reset
          </button>
        </div>
      }
    >
      <FilterPanel value={draft} onChange={setDraft} showSort={false} />
      <div className="sticky bottom-0 -mx-6 bg-gradient-to-t from-bg via-bg to-bg/0 px-6 pt-4">
        <Button size="lg" className="w-full" onClick={onApply}>
          {n === null ? "Show bettors" : n === 0 ? "No bettors match" : `Show ${n} bettor${n === 1 ? "" : "s"}`}
        </Button>
      </div>
    </Sheet>
  );
}

function SportPill({ on, onClick, label, sport }: { on: boolean; onClick: () => void; label: string; sport?: string }) {
  return (
    <motion.button type="button" aria-pressed={on} whileTap={{ scale: 0.94 }} onClick={() => (haptic(), onClick())} className={clsx("flex h-11 shrink-0 items-center gap-2 rounded-full pr-4 text-[15px] font-semibold transition-colors duration-300", sport ? "pl-2" : "pl-4", on ? "bg-ink text-bg" : "bg-surface text-ink")}>
      {sport && (
        <span className={clsx("flex h-7 w-7 items-center justify-center rounded-full", on ? "bg-white/15" : "bg-surface-2")}>
          <SportIcon sport={sport} size={17} />
        </span>
      )}
      {label}
    </motion.button>
  );
}

function Empty({ onReset }: { onReset: () => void }) {
  return (
    <div className="rounded-[28px] bg-surface p-8 text-center">
      <div className="title text-[22px]">No one matches all of that</div>
      <p className="mt-2 text-[15px] text-ink-2">Try a longer time period, or loosen one of the rules.</p>
      <Button variant="soft" className="mt-5" onClick={onReset}>
        Reset filters
      </Button>
    </div>
  );
}

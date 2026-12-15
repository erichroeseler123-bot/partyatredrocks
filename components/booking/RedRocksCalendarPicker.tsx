"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Calendar, ChevronDown, ChevronLeft, ChevronRight, Music, X } from "lucide-react";
import {
  formatFullShowDate,
  formatShortShowDate,
  type CanonicalRedRocksBookingShow,
} from "@/lib/shows/redRocksBookingCatalog";
import {
  buildCalendarMonthGrid,
  buildUpcomingSeasonMonths,
  CALENDAR_WEEKDAY_LABELS,
  formatCalendarMonthHeading,
  groupShowsByDateKey,
  parseDateKeyParts,
  resolveInitialCalendarMonth,
  shiftCalendarMonth,
  toMonthKey,
  type CalendarMonthKey,
} from "@/lib/shows/calendarGrid";

type RedRocksCalendarPickerProps = {
  id?: string;
  testId?: string;
  value: string;
  catalog: CanonicalRedRocksBookingShow[];
  todayDateKey: string;
  allowPastDates?: boolean;
  placeholder?: string;
  ariaLabelledBy?: string;
  triggerClassName?: string;
  closeSignal?: number;
  onOpenChange?: (isOpen: boolean) => void;
  onChange: (dateKey: string) => void;
  onSelectShow?: (show: CanonicalRedRocksBookingShow) => void;
};

export function RedRocksCalendarPicker({
  id,
  testId = "show-date-input",
  value,
  catalog,
  todayDateKey,
  allowPastDates = true,
  placeholder = "Select concert date…",
  ariaLabelledBy,
  triggerClassName,
  closeSignal = 0,
  onOpenChange,
  onChange,
  onSelectShow,
}: RedRocksCalendarPickerProps) {
  const reactId = useId();
  const triggerId = id || `${reactId}-date-trigger`;
  const dialogId = `${reactId}-date-dialog`;

  const [isOpen, setIsOpen] = useState(false);
  const [hoveredDateKey, setHoveredDateKey] = useState<string | null>(null);
  const [viewMonth, setViewMonth] = useState<CalendarMonthKey>(() =>
    resolveInitialCalendarMonth(value, catalog, todayDateKey)
  );

  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  function setCalendarOpen(next: boolean) {
    setIsOpen(next);
    onOpenChangeRef.current?.(next);
  }

  const showsByDate = useMemo(() => groupShowsByDateKey(catalog), [catalog]);
  const seasonMonths = useMemo(
    () => buildUpcomingSeasonMonths(catalog, todayDateKey),
    [catalog, todayDateKey]
  );

  const activeMonthKey = toMonthKey(viewMonth.year, viewMonth.month);
  const gridCells = useMemo(
    () => buildCalendarMonthGrid(viewMonth.year, viewMonth.month),
    [viewMonth.month, viewMonth.year]
  );

  const monthShows = useMemo(
    () =>
      catalog.filter((show) => {
        if (!show.dateKey.startsWith(`${activeMonthKey}-`)) return false;
        if (!allowPastDates && (show.isPastShow || show.dateKey < todayDateKey)) return false;
        return true;
      }),
    [activeMonthKey, allowPastDates, catalog, todayDateKey]
  );

  const minMonthKey = useMemo(() => {
    if (allowPastDates) return "2026-01";
    const todayParts = parseDateKeyParts(todayDateKey);
    return todayParts ? toMonthKey(todayParts.year, todayParts.month) : "2026-01";
  }, [allowPastDates, todayDateKey]);

  const canGoPrevMonth = activeMonthKey > minMonthKey;
  const canGoNextMonth = viewMonth.year < 2028 || (viewMonth.year === 2028 && viewMonth.month < 12);

  useEffect(() => {
    if (closeSignal > 0) {
      setCalendarOpen(false);
    }
  }, [closeSignal]);

  useEffect(() => {
    if (!isOpen) return;

    function handleOutsideMouseDown(ev: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(ev.target as Node)) {
        setCalendarOpen(false);
      }
    }

    function handleKeyDown(ev: KeyboardEvent) {
      if (ev.key === "Escape") {
        ev.preventDefault();
        setCalendarOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("mousedown", handleOutsideMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  function openCalendar() {
    setViewMonth(resolveInitialCalendarMonth(value, catalog, todayDateKey));
    setHoveredDateKey(null);
    setCalendarOpen(true);
  }

  function toggleCalendar() {
    if (isOpen) {
      setCalendarOpen(false);
    } else {
      openCalendar();
    }
  }

  function handlePickDate(dateKey: string) {
    setCalendarOpen(false);
    setHoveredDateKey(null);
    onChange(dateKey);
  }

  function handlePickShowDirect(show: CanonicalRedRocksBookingShow) {
    setCalendarOpen(false);
    setHoveredDateKey(null);
    if (onSelectShow) {
      onSelectShow(show);
    } else {
      onChange(show.dateKey);
    }
  }

  const previewDateKey = hoveredDateKey || (value && value.startsWith(`${activeMonthKey}-`) ? value : null);
  const previewShows = previewDateKey ? showsByDate.get(previewDateKey) ?? [] : [];

  const displayLabel = value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatShortShowDate(value) : "";
  const selectedDayShows = value ? showsByDate.get(value) ?? [] : [];

  return (
    <div ref={rootRef} className="relative min-w-0">
      <div className="relative flex items-center">
        <button
          ref={triggerRef}
          id={triggerId}
          type="button"
          data-testid={testId}
          data-date-value={value || ""}
          aria-labelledby={ariaLabelledBy}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          aria-controls={dialogId}
          onClick={toggleCalendar}
          className={
            triggerClassName ||
            [
              "flex min-h-11 w-full min-w-0 items-center justify-between gap-2 rounded-xl border bg-[#0f172a] px-3.5 py-2.5 text-left text-base font-medium transition focus:outline-none sm:text-sm",
              isOpen
                ? "border-[#ffb07c] ring-2 ring-[#ffb07c]/25"
                : "border-white/20 hover:border-[#ffb07c]/65 focus:border-[#ffb07c]",
              displayLabel ? "text-white" : "text-white/55",
            ].join(" ")
          }
        >
          <span className="flex min-w-0 items-center gap-2 truncate">
            <Calendar className="h-4 w-4 shrink-0 text-[#ffb07c]" aria-hidden="true" />
            <span className="truncate">
              {displayLabel || placeholder}
              {displayLabel && selectedDayShows.length === 1 ? (
                <span className="ml-1.5 hidden text-xs font-normal text-white/65 sm:inline">
                  · {selectedDayShows[0].title}
                </span>
              ) : null}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1 text-white/60">
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-150 ${isOpen ? "rotate-180 text-[#ffb07c]" : ""}`}
              aria-hidden="true"
            />
          </span>
        </button>

        {value ? (
          <button
            type="button"
            aria-label="Clear selected date"
            onClick={(ev) => {
              ev.stopPropagation();
              onChange("");
            }}
            className="absolute right-9 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-white/55 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {isOpen ? (
        <div
          id={dialogId}
          role="dialog"
          aria-modal="false"
          aria-label="Choose a Red Rocks concert date"
          data-testid="red-rocks-calendar-popover"
          className="absolute left-0 z-50 mt-2 w-full max-w-[calc(100vw-1.5rem)] rounded-2xl border border-white/20 bg-[#0b1326] p-3.5 text-white shadow-[0_28px_80px_rgba(0,0,0,0.88)] sm:w-[388px] sm:p-4"
        >
          {/* Header: Month Navigation */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={!canGoPrevMonth}
              aria-label="Previous month"
              data-testid="calendar-prev-month"
              onClick={() => setViewMonth((prev) => shiftCalendarMonth(prev.year, prev.month, -1))}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-white transition hover:border-[#ffb07c]/60 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-30"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <div className="text-center">
              <div
                data-testid="calendar-month-heading"
                className="text-sm font-black tracking-tight text-white sm:text-[15px]"
              >
                {formatCalendarMonthHeading(viewMonth.year, viewMonth.month)}
              </div>
              <div className="text-[10.5px] font-semibold text-[#ffb07c]">
                {monthShows.length > 0
                  ? `${monthShows.length} verified Red Rocks ${monthShows.length === 1 ? "concert" : "concerts"}`
                  : "No verified concerts listed yet"}
              </div>
            </div>

            <button
              type="button"
              disabled={!canGoNextMonth}
              aria-label="Next month"
              data-testid="calendar-next-month"
              onClick={() => setViewMonth((prev) => shiftCalendarMonth(prev.year, prev.month, 1))}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-white transition hover:border-[#ffb07c]/60 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-30"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Season Quick-Jump Month Strip */}
          {seasonMonths.length > 0 ? (
            <div
              aria-label="Jump to 2027 concert month"
              className="mt-3 flex flex-wrap gap-1.5 border-b border-white/10 pb-3"
            >
              {seasonMonths.map((item) => {
                const isActiveMonth = item.monthKey === activeMonthKey;
                return (
                  <button
                    key={item.monthKey}
                    type="button"
                    data-testid={`calendar-month-pill-${item.monthKey}`}
                    onClick={() => {
                      setViewMonth({ year: item.year, month: item.month });
                      setHoveredDateKey(null);
                    }}
                    className={[
                      "rounded-full border px-2.5 py-1 text-[11px] font-bold transition",
                      isActiveMonth
                        ? "border-[#ffb07c] bg-[#ffb07c] text-[#140804]"
                        : "border-white/14 bg-white/[0.04] text-white/80 hover:border-[#ffb07c]/50 hover:text-white",
                    ].join(" ")}
                  >
                    {item.shortLabel}
                    <span className={isActiveMonth ? "ml-1 opacity-75" : "ml-1 text-[#ffb07c]"}>
                      {item.count}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}

          {/* Weekday Headers */}
          <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[10.5px] font-black uppercase tracking-wider text-white/45">
            {CALENDAR_WEEKDAY_LABELS.map((dayLabel) => (
              <div key={dayLabel} className="py-1">
                {dayLabel}
              </div>
            ))}
          </div>

          {/* Month Day Grid */}
          <div className="mt-1 grid grid-cols-7 gap-1" role="grid" aria-label={formatCalendarMonthHeading(viewMonth.year, viewMonth.month)}>
            {gridCells.map((cell, idx) => {
              if (!cell) {
                return <div key={`empty-${idx}`} className="h-10" aria-hidden="true" />;
              }

              const dayShows = showsByDate.get(cell.dateKey) ?? [];
              const isPast = cell.dateKey < todayDateKey;
              const isDisabled = !allowPastDates && isPast;
              const isSelected = value === cell.dateKey;
              const hasShow = dayShows.length > 0;
              const hasFutureShow = hasShow && !isPast;
              const isToday = cell.dateKey === todayDateKey;

              const ariaText = hasShow
                ? `${formatFullShowDate(cell.dateKey)} — ${dayShows.map((s) => s.title).join(", ")}`
                : `${formatFullShowDate(cell.dateKey)}${isPast ? " (past date)" : ""}`;

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  disabled={isDisabled}
                  data-testid={`calendar-day-${cell.dateKey}`}
                  data-has-show={hasShow ? "true" : "false"}
                  aria-label={ariaText}
                  aria-pressed={isSelected}
                  onMouseEnter={() => setHoveredDateKey(cell.dateKey)}
                  onMouseLeave={() => setHoveredDateKey((prev) => (prev === cell.dateKey ? null : prev))}
                  onFocus={() => setHoveredDateKey(cell.dateKey)}
                  onClick={() => handlePickDate(cell.dateKey)}
                  className={[
                    "relative flex h-10 flex-col items-center justify-center rounded-xl border text-xs transition focus:outline-none focus:ring-2 focus:ring-[#ffb07c]",
                    isDisabled
                      ? "cursor-not-allowed border-transparent bg-transparent text-white/20"
                      : isSelected
                        ? "border-[#ffb07c] bg-[#ff7a4d] font-black text-[#140804] shadow-[0_6px_18px_rgba(255,122,77,0.35)]"
                        : hasFutureShow
                          ? "border-[#ffb07c]/45 bg-[#ffb07c]/14 font-black text-white hover:border-[#ffb07c] hover:bg-[#ffb07c]/28"
                          : isPast && hasShow
                            ? "border-amber-400/25 bg-amber-500/10 font-semibold text-amber-200/75 hover:border-amber-400/50"
                            : isPast
                              ? "border-transparent bg-transparent text-white/30 hover:bg-white/6 hover:text-white/60"
                              : "border-transparent bg-white/[0.02] font-medium text-white/75 hover:border-white/20 hover:bg-white/10 hover:text-white",
                    isToday && !isSelected ? "ring-1 ring-[#8fd0ff]/60" : "",
                  ].join(" ")}
                >
                  <span className="leading-none">{cell.day}</span>
                  {hasShow ? (
                    <span
                      aria-hidden="true"
                      className={[
                        "mt-1 h-1.5 w-1.5 rounded-full",
                        isSelected
                          ? "bg-[#140804]"
                          : isPast
                            ? "bg-amber-300/80"
                            : "bg-[#ffb07c]",
                      ].join(" ")}
                    />
                  ) : null}
                  {dayShows.length > 1 ? (
                    <span
                      aria-hidden="true"
                      className="absolute right-1 top-0.5 text-[9px] font-black leading-none text-[#8fd0ff]"
                    >
                      {dayShows.length}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Live Hover / Focus Concert Preview Bar */}
          <div
            data-testid="calendar-show-preview"
            className="mt-3 rounded-xl border border-white/12 bg-black/35 px-3 py-2 text-xs"
          >
            {previewDateKey && previewShows.length > 0 ? (
              <div className="flex items-start gap-2">
                <Music className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#ffb07c]" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="truncate font-black text-white">
                    {previewShows[0].title}
                    {previewShows.length > 1 ? ` (+${previewShows.length - 1} more)` : ""}
                  </div>
                  <div className="truncate text-[11px] text-white/70">
                    {previewShows[0].dateLabel} · {previewShows[0].startTimeLabel}
                    {previewShows[0].supportLabel ? ` · w/ ${previewShows[0].supportLabel}` : ""}
                  </div>
                </div>
              </div>
            ) : previewDateKey ? (
              <div className="text-[11px] text-white/65">
                <span className="font-bold text-white/85">{formatShortShowDate(previewDateKey)}:</span>{" "}
                No verified Red Rocks concert listed on this date yet. Click to check custom/presale options.
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 text-[11px] text-white/70">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#ffb07c]" aria-hidden="true" />
                  Highlighted dates have verified Red Rocks shows
                </span>
              </div>
            )}
          </div>

          {/* Compact Scrollable List of Shows in the Active Month (Great for Mobile & Quick Tapping) */}
          {monthShows.length > 0 ? (
            <div className="mt-2.5 border-t border-white/10 pt-2.5">
              <div className="mb-1.5 text-[10px] font-black uppercase tracking-[0.16em] text-white/55">
                Shows in {formatCalendarMonthHeading(viewMonth.year, viewMonth.month)}
              </div>
              <div className="max-h-36 space-y-1 overflow-y-auto overscroll-contain pr-0.5">
                {monthShows.map((show) => {
                  const isCurrent = show.dateKey === value;
                  const isHovered = show.dateKey === hoveredDateKey;
                  return (
                    <button
                      key={show.id}
                      type="button"
                      data-testid={`calendar-month-show-${show.id}`}
                      onMouseEnter={() => setHoveredDateKey(show.dateKey)}
                      onMouseLeave={() => setHoveredDateKey((prev) => (prev === show.dateKey ? null : prev))}
                      onClick={() => handlePickShowDirect(show)}
                      className={[
                        "flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition",
                        isCurrent
                          ? "bg-[#ffb07c]/22 text-white"
                          : isHovered
                            ? "bg-white/12 text-white"
                            : "bg-white/[0.03] text-white/88 hover:bg-white/10",
                      ].join(" ")}
                    >
                      <span className="min-w-0 truncate font-bold">{show.title}</span>
                      <span className="shrink-0 text-[11px] font-semibold text-[#ffb07c]">
                        {show.dateLabel.replace(/,\s*\d{4}$/, "")}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

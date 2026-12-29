'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Calendar, Check, ChevronDown, X } from 'lucide-react';
import type { Story } from '@/src/lib/types.ts';
import { formatShortDate, getTodayIso } from '@/src/lib/format.ts';

export type DateRangePreset =
  | 'all'
  | 'overdue'
  | 'today'
  | 'next7'
  | 'next30'
  | 'thisMonth'
  | 'noDueDate'
  | 'custom';

export interface DateRangeValue {
  preset: DateRangePreset;
  from: string;
  to: string;
}

export const DEFAULT_DATE_RANGE: DateRangeValue = {
  preset: 'all',
  from: '',
  to: '',
};

const PRESET_OPTIONS: { id: Exclude<DateRangePreset, 'custom'>; label: string }[] = [
  { id: 'all', label: 'Any date' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'today', label: 'Today' },
  { id: 'next7', label: 'Next 7 days' },
  { id: 'next30', label: 'Next 30 days' },
  { id: 'thisMonth', label: 'This month' },
  { id: 'noDueDate', label: 'No due date' },
];

function addDaysToIso(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + days);
  const yy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function getMonthBoundsIso(baseIso: string): { start: string; end: string } {
  const [y, m] = baseIso.split('-').map(Number);
  const start = `${y}-${String(m).padStart(2, '0')}-01`;
  const lastDay = new Date(y, m, 0).getDate();
  const end = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  return { start, end };
}

export function isDateRangeActive(range: DateRangeValue): boolean {
  if (range.preset === 'all') return false;
  if (range.preset === 'custom') return Boolean(range.from || range.to);
  return true;
}

export function formatDateRangeLabel(range: DateRangeValue): string {
  if (range.preset === 'all') return 'Due Date';
  if (range.preset === 'custom') {
    if (range.from && range.to) {
      return `${formatShortDate(range.from)} – ${formatShortDate(range.to)}`;
    }
    if (range.from) return `From ${formatShortDate(range.from)}`;
    if (range.to) return `Until ${formatShortDate(range.to)}`;
    return 'Due Date';
  }
  const found = PRESET_OPTIONS.find((opt) => opt.id === range.preset);
  return found ? found.label : 'Due Date';
}

export function matchesDateRange(
  story: Story,
  range: DateRangeValue,
  todayIso: string = getTodayIso()
): boolean {
  if (range.preset === 'all') return true;

  if (range.preset === 'noDueDate') {
    return !story.dueDate;
  }

  if (range.preset === 'overdue') {
    return Boolean(story.dueDate && story.status !== 'Done' && story.dueDate < todayIso);
  }

  if (!story.dueDate) return false;

  if (range.preset === 'today') {
    return story.dueDate === todayIso;
  }

  if (range.preset === 'next7') {
    const endIso = addDaysToIso(todayIso, 7);
    return story.dueDate >= todayIso && story.dueDate <= endIso;
  }

  if (range.preset === 'next30') {
    const endIso = addDaysToIso(todayIso, 30);
    return story.dueDate >= todayIso && story.dueDate <= endIso;
  }

  if (range.preset === 'thisMonth') {
    const { start, end } = getMonthBoundsIso(todayIso);
    return story.dueDate >= start && story.dueDate <= end;
  }

  if (range.preset === 'custom') {
    if (range.from && story.dueDate < range.from) return false;
    if (range.to && story.dueDate > range.to) return false;
    return true;
  }

  return true;
}

interface DateRangeDropdownProps {
  value: DateRangeValue;
  onChange: (next: DateRangeValue) => void;
  align?: 'left' | 'right';
}

export default function DateRangeDropdown({
  value,
  onChange,
  align = 'right',
}: DateRangeDropdownProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const active = isDateRangeActive(value);
  const triggerLabel = formatDateRangeLabel(value);

  const selectPreset = (preset: Exclude<DateRangePreset, 'custom'>) => {
    onChange({ preset, from: '', to: '' });
    setOpen(false);
  };

  const handleFromChange = (nextFrom: string) => {
    const adjustedTo = value.to && nextFrom && nextFrom > value.to ? '' : value.to;
    if (!nextFrom && !adjustedTo) {
      onChange(DEFAULT_DATE_RANGE);
      return;
    }
    onChange({ preset: 'custom', from: nextFrom, to: adjustedTo });
  };

  const handleToChange = (nextTo: string) => {
    const adjustedFrom = value.from && nextTo && nextTo < value.from ? '' : value.from;
    if (!adjustedFrom && !nextTo) {
      onChange(DEFAULT_DATE_RANGE);
      return;
    }
    onChange({ preset: 'custom', from: adjustedFrom, to: nextTo });
  };

  return (
    <div ref={containerRef} className={`relative ${open ? 'z-50' : ''}`}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-full border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          active
            ? 'bg-stone-900 border-stone-900 text-white shadow-xs'
            : 'btn-glass text-stone-800'
        }`}
      >
        <Calendar
          className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-white/85' : 'text-stone-500'}`}
          aria-hidden="true"
        />
        <span className={value.preset === 'custom' && active ? 'font-mono tabular-nums' : ''}>
          {triggerLabel}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
            role="dialog"
            aria-label="Filter stories by due date range"
            className={`glass-modal absolute top-full mt-1.5 z-50 w-64 rounded-xl overflow-hidden ${
              align === 'right' ? 'right-0' : 'left-0'
            }`}
          >
            <div className="py-1.5">
              <p className="px-3 pb-1 text-[11px] font-medium text-slate-400">
                Quick range
              </p>
              {PRESET_OPTIONS.map((option) => {
                const selected = value.preset === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => selectPreset(option.id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-xs transition-colors cursor-pointer ${
                      selected
                        ? 'bg-white/75 text-stone-950 font-medium'
                        : 'text-stone-700 hover:bg-white/45'
                    }`}
                  >
                    <span>{option.label}</span>
                    {selected && (
                      <Check className="w-3.5 h-3.5 text-stone-900 shrink-0" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="border-t border-slate-100 p-3 flex flex-col gap-2.5 bg-slate-50/50">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-medium text-slate-500">
                  Custom date range
                </p>
                {active && (
                  <button
                    type="button"
                    onClick={() => onChange(DEFAULT_DATE_RANGE)}
                    className="inline-flex items-center gap-0.5 text-[11px] font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                    <span>Clear</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-slate-500">From</span>
                  <input
                    type="date"
                    value={value.from}
                    max={value.to || undefined}
                    onChange={(e) => handleFromChange(e.target.value)}
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-slate-500">To</span>
                  <input
                    type="date"
                    value={value.to}
                    min={value.from || undefined}
                    onChange={(e) => handleToChange(e.target.value)}
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                  />
                </label>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface MultiSelectOption {
  value: string;
  label: string;
  count?: number;
  icon?: React.ReactNode;
}

interface MultiSelectDropdownProps {
  label: string;
  options: MultiSelectOption[];
  selectedValues: string[];
  onChange: (nextValues: string[]) => void;
  searchable?: boolean;
  searchPlaceholder?: string;
  align?: 'left' | 'right';
}

export default function MultiSelectDropdown({
  label,
  options,
  selectedValues,
  onChange,
  searchable = false,
  searchPlaceholder = 'Filter options...',
  align = 'right',
}: MultiSelectDropdownProps) {
  const [open, setOpen] = useState(false);
  const [optionQuery, setOptionQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleToggleOpen = () => {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen) {
      setOptionQuery('');
      if (searchable) {
        window.setTimeout(() => searchInputRef.current?.focus(), 40);
      }
    }
  };

  const filteredOptions = useMemo(() => {
    const q = optionQuery.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => opt.label.toLowerCase().includes(q));
  }, [options, optionQuery]);

  const selectedSet = useMemo(
    () => new Set(selectedValues),
    [selectedValues]
  );

  const toggleValue = (value: string) => {
    if (selectedSet.has(value)) {
      onChange(selectedValues.filter((v) => v !== value));
    } else {
      onChange([...selectedValues, value]);
    }
  };

  const selectAllVisible = () => {
    const merged = new Set(selectedValues);
    for (const opt of filteredOptions) {
      merged.add(opt.value);
    }
    onChange(Array.from(merged));
  };

  const clearSelection = () => {
    onChange([]);
  };

  const selectedCount = selectedValues.length;
  const triggerText =
    selectedCount === 0
      ? label
      : selectedCount === 1
        ? `${label}: ${
            options.find((o) => o.value === selectedValues[0])?.label ?? '1'
          }`
        : `${label} (${selectedCount})`;

  return (
    <div ref={containerRef} className={`relative ${open ? 'z-50' : ''}`}>
      <button
        type="button"
        onClick={handleToggleOpen}
        aria-expanded={open}
        aria-haspopup="menu"
        className={`inline-flex items-center justify-between gap-2 px-3.5 py-1.5 text-xs font-medium rounded-full border transition-colors whitespace-nowrap shrink-0 cursor-pointer max-w-[220px] ${
          selectedCount > 0
            ? 'bg-stone-900 border-stone-900 text-white shadow-xs'
            : 'btn-glass text-stone-800'
        }`}
      >
        <span className="truncate">{triggerText}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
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
            role="menu"
            aria-label={`Filter by ${label}`}
            className={`glass-modal absolute top-full mt-1.5 z-50 w-60 rounded-xl overflow-hidden ${
              align === 'right' ? 'right-0' : 'left-0'
            }`}
          >
            {searchable && (
              <div className="p-2 border-b border-slate-100 relative">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={optionQuery}
                  onChange={(e) => setOptionQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  className="w-full rounded border border-slate-200 bg-slate-50 pl-7 pr-7 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-600 focus:outline-none"
                />
                {optionQuery && (
                  <button
                    type="button"
                    onClick={() => setOptionQuery('')}
                    aria-label="Clear option search"
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}

            <div className="max-h-56 overflow-y-auto py-1">
              {filteredOptions.length === 0 ? (
                <p className="px-3 py-4 text-xs text-center text-slate-500">
                  No matching options
                </p>
              ) : (
                filteredOptions.map((option) => {
                  const checked = selectedSet.has(option.value);
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={checked}
                      onClick={() => toggleValue(option.value)}
                      className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs transition-colors cursor-pointer ${
                        checked
                          ? 'bg-white/75 text-stone-950 font-medium'
                          : 'text-stone-700 hover:bg-white/45'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          aria-hidden="true"
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                            checked
                              ? 'bg-stone-900 border-stone-900 text-white'
                              : 'bg-white/80 border-stone-400/50'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                        {option.icon && (
                          <span className="shrink-0" aria-hidden="true">
                            {option.icon}
                          </span>
                        )}
                        <span className="truncate">{option.label}</span>
                      </span>

                      {option.count !== undefined && (
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                          {option.count}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>

            <div className="px-3 py-2 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2 text-[11px]">
              <button
                type="button"
                onClick={selectAllVisible}
                disabled={filteredOptions.length === 0}
                className="font-medium text-slate-600 hover:text-slate-900 disabled:opacity-40 cursor-pointer"
              >
                Select all
              </button>
              <button
                type="button"
                onClick={clearSelection}
                disabled={selectedCount === 0}
                className="font-medium text-stone-900 hover:underline disabled:opacity-40 cursor-pointer"
              >
                Clear
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

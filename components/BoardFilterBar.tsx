'use client';

import React, { useMemo } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Minus,
  SlidersHorizontal,
  UserX,
  X,
} from 'lucide-react';
import { STORY_PRIORITIES, type Story } from '@/src/lib/types.ts';
import { getInitials } from '@/src/lib/format.ts';
import MultiSelectDropdown, {
  type MultiSelectOption,
} from './MultiSelectDropdown.tsx';

export const UNASSIGNED_FILTER_VALUE = '__unassigned__';
export const NO_PRIORITY_FILTER_VALUE = '__none__';

interface BoardFilterBarProps {
  stories: Story[];
  knownAssignees: string[];
  filteredCount: number;
  selectedAssignees: string[];
  selectedPriorities: string[];
  onChangeAssignees: (next: string[]) => void;
  onChangePriorities: (next: string[]) => void;
}

export default function BoardFilterBar({
  stories,
  knownAssignees,
  filteredCount,
  selectedAssignees,
  selectedPriorities,
  onChangeAssignees,
  onChangePriorities,
}: BoardFilterBarProps) {
  const assigneeCounts = useMemo(() => {
    const counts = new Map<string, number>();
    let unassigned = 0;

    for (const story of stories) {
      const name = story.assignee?.trim();
      if (name) {
        counts.set(name, (counts.get(name) ?? 0) + 1);
      } else {
        unassigned += 1;
      }
    }

    return { counts, unassigned };
  }, [stories]);

  const priorityCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const story of stories) {
      const key = story.priority ?? NO_PRIORITY_FILTER_VALUE;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [stories]);

  const assigneeDropdownOptions = useMemo<MultiSelectOption[]>(() => {
    const opts: MultiSelectOption[] = knownAssignees.map((name) => ({
      value: name,
      label: name,
      count: assigneeCounts.counts.get(name) ?? 0,
    }));

    if (
      assigneeCounts.unassigned > 0 ||
      selectedAssignees.includes(UNASSIGNED_FILTER_VALUE)
    ) {
      opts.push({
        value: UNASSIGNED_FILTER_VALUE,
        label: 'Unassigned',
        count: assigneeCounts.unassigned,
        icon: <UserX className="w-3.5 h-3.5 text-slate-400" />,
      });
    }

    return opts;
  }, [knownAssignees, assigneeCounts, selectedAssignees]);

  const selectedAssigneeSet = useMemo(
    () => new Set(selectedAssignees),
    [selectedAssignees]
  );
  const selectedPrioritySet = useMemo(
    () => new Set(selectedPriorities),
    [selectedPriorities]
  );

  const toggleAssignee = (value: string) => {
    if (selectedAssigneeSet.has(value)) {
      onChangeAssignees(selectedAssignees.filter((v) => v !== value));
    } else {
      onChangeAssignees([...selectedAssignees, value]);
    }
  };

  const togglePriority = (value: string) => {
    if (selectedPrioritySet.has(value)) {
      onChangePriorities(selectedPriorities.filter((v) => v !== value));
    } else {
      onChangePriorities([...selectedPriorities, value]);
    }
  };

  const hasBarFilters =
    selectedAssignees.length > 0 || selectedPriorities.length > 0;

  const showInlineAssignees = knownAssignees.length <= 6;
  const showUnassignedChip =
    assigneeCounts.unassigned > 0 ||
    selectedAssigneeSet.has(UNASSIGNED_FILTER_VALUE);
  const nonePriorityCount = priorityCounts.get(NO_PRIORITY_FILTER_VALUE) ?? 0;
  const showNoPriorityChip =
    nonePriorityCount > 0 || selectedPrioritySet.has(NO_PRIORITY_FILTER_VALUE);

  return (
    <div
      role="region"
      aria-label="Filter stories by team members and priority"
      className="relative z-20 mb-4 glass-panel rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 min-w-0">
        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 shrink-0">
          <SlidersHorizontal
            className="w-3.5 h-3.5 text-slate-400"
            aria-hidden="true"
          />
          <span>Filter</span>
        </div>

        <span
          aria-hidden="true"
          className="hidden sm:block w-px h-4 bg-stone-900/12 shrink-0"
        />

        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filter by assigned team member"
        >
          {showInlineAssignees ? (
            <>
              {knownAssignees.map((person) => {
                const active = selectedAssigneeSet.has(person);
                const count = assigneeCounts.counts.get(person) ?? 0;
                return (
                  <button
                    key={person}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleAssignee(person)}
                    className={`inline-flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full text-xs border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-stone-900 border-stone-900 text-white font-medium shadow-xs'
                        : 'bg-white/65 border-white/75 text-stone-800 hover:bg-white/95'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`w-5 h-5 rounded-full text-[10px] font-semibold flex items-center justify-center shrink-0 ${
                        active
                          ? 'bg-white text-stone-900'
                          : 'bg-stone-200/80 text-stone-700'
                      }`}
                    >
                      {active ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        getInitials(person)
                      )}
                    </span>
                    <span>{person}</span>
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        active ? 'text-white/75' : 'text-stone-500'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}

              {showUnassignedChip && (
                <button
                  type="button"
                  aria-pressed={selectedAssigneeSet.has(UNASSIGNED_FILTER_VALUE)}
                  onClick={() => toggleAssignee(UNASSIGNED_FILTER_VALUE)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedAssigneeSet.has(UNASSIGNED_FILTER_VALUE)
                      ? 'bg-stone-900 border-stone-900 text-white font-medium shadow-xs'
                      : 'bg-white/55 border-dashed border-stone-900/20 text-stone-700 hover:bg-white/90'
                  }`}
                >
                  <UserX className="w-3 h-3 opacity-70" aria-hidden="true" />
                  <span>Unassigned</span>
                  <span className="font-mono text-[11px] tabular-nums opacity-70">
                    {assigneeCounts.unassigned}
                  </span>
                </button>
              )}

              {knownAssignees.length === 0 && !showUnassignedChip && (
                <span className="text-xs text-slate-400">No assignees yet</span>
              )}
            </>
          ) : (
            <MultiSelectDropdown
              label="Team Members"
              options={assigneeDropdownOptions}
              selectedValues={selectedAssignees}
              onChange={onChangeAssignees}
              searchable
              searchPlaceholder="Find team member..."
              align="left"
            />
          )}
        </div>

        <span
          aria-hidden="true"
          className="hidden md:block w-px h-4 bg-stone-900/12 shrink-0"
        />

        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filter by priority label"
        >
          {STORY_PRIORITIES.map((priority) => {
            const active = selectedPrioritySet.has(priority);
            const count = priorityCounts.get(priority) ?? 0;

            const activeClass =
              priority === 'High'
                ? 'bg-red-50 border-red-300 text-red-800 font-medium'
                : priority === 'Medium'
                  ? 'bg-amber-50 border-amber-300 text-amber-800 font-medium'
                  : 'bg-slate-100 border-slate-300 text-slate-900 font-medium';

            const icon =
              priority === 'High' ? (
                <ArrowUp
                  className={`w-3 h-3 shrink-0 ${
                    active ? 'text-red-600' : 'text-red-500'
                  }`}
                  aria-hidden="true"
                />
              ) : priority === 'Medium' ? (
                <Minus
                  className={`w-3 h-3 shrink-0 ${
                    active ? 'text-amber-600' : 'text-amber-500'
                  }`}
                  aria-hidden="true"
                />
              ) : (
                <ArrowDown
                  className="w-3 h-3 shrink-0 text-slate-500"
                  aria-hidden="true"
                />
              );

            return (
              <button
                key={priority}
                type="button"
                aria-pressed={active}
                onClick={() => togglePriority(priority)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? activeClass
                    : 'bg-white/70 border-slate-300/50 text-slate-700 hover:border-slate-400/60 hover:bg-white/95'
                }`}
              >
                {icon}
                <span>{priority}</span>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    active ? 'opacity-80' : 'text-slate-400'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}

          {showNoPriorityChip && (
            <button
              type="button"
              aria-pressed={selectedPrioritySet.has(NO_PRIORITY_FILTER_VALUE)}
              onClick={() => togglePriority(NO_PRIORITY_FILTER_VALUE)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedPrioritySet.has(NO_PRIORITY_FILTER_VALUE)
                  ? 'bg-slate-100/90 border-slate-300 text-slate-900 font-medium'
                  : 'bg-white/60 border-dashed border-slate-300/80 text-slate-600 hover:bg-white/90'
              }`}
            >
              <span>No priority</span>
              <span className="font-mono text-[11px] tabular-nums text-slate-400">
                {nonePriorityCount}
              </span>
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3 ml-auto text-xs shrink-0">
        <span className="font-mono tabular-nums text-slate-500 whitespace-nowrap">
          {filteredCount} / {stories.length}
        </span>

        {hasBarFilters && (
          <button
            type="button"
            onClick={() => {
              onChangeAssignees([]);
              onChangePriorities([]);
            }}
            className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900 cursor-pointer whitespace-nowrap"
          >
            <X className="w-3 h-3" aria-hidden="true" />
            <span>Clear</span>
          </button>
        )}
      </div>
    </div>
  );
}

'use client';

import React from 'react';
import { ArrowRight, ArrowUp, Minus } from 'lucide-react';

interface SignInLandingProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  error: string | null;
}

const PREVIEW_COLUMNS = [
  {
    name: 'To Do',
    count: 2,
    items: [
      {
        key: 'ST-12',
        priority: 'High',
        title: 'Refine onboarding checklist for new project teams',
        assignee: 'Maya Patel',
        due: 'Jan 12',
      },
      {
        key: 'ST-13',
        priority: 'Medium',
        title: 'Export sprint stories to CSV for weekly review',
        assignee: 'David Kim',
        due: 'Jan 16',
      },
    ],
  },
  {
    name: 'In Progress',
    count: 1,
    items: [
      {
        key: 'ST-10',
        priority: 'High',
        title: 'Optimize status and position indexes on board query',
        assignee: 'James Carter',
        due: 'Jan 10',
      },
    ],
  },
  {
    name: 'Review',
    count: 1,
    items: [
      {
        key: 'ST-09',
        priority: 'Medium',
        title: 'Keyboard navigation for story quick-edit drawer',
        assignee: 'Maya Patel',
        due: 'Jan 11',
      },
    ],
  },
  {
    name: 'Done',
    count: 1,
    items: [
      {
        key: 'ST-08',
        priority: 'Medium',
        title: 'Audit WCAG AA contrast across muted card labels',
        assignee: 'Hannah Morales',
        due: 'Jan 06',
      },
    ],
  },
];

export default function SignInLanding({
  onSignIn,
  isSigningIn,
  error,
}: SignInLandingProps) {
  return (
    <div className="min-h-screen chromium-canvas px-4 sm:px-6 lg:px-8 py-4 flex flex-col gap-6">
      <header className="w-full max-w-6xl mx-auto h-14 spatial-capsule rounded-full px-5 flex items-center justify-between gap-8 sticky top-4 z-20">
        <span className="text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0">
          RelayBoard
        </span>

        <button
          type="button"
          onClick={onSignIn}
          disabled={isSigningIn}
          className="px-4 py-1.5 text-xs font-semibold rounded-full bg-white text-stone-900 hover:bg-stone-100 shadow-sm disabled:opacity-60 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          {isSigningIn ? 'Signing in...' : 'Sign In'}
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center py-6">
        <div className="w-full max-w-6xl spatial-window rounded-[32px] p-6 sm:p-10 lg:p-12 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-5 flex flex-col items-start">
            <h1 className="text-[clamp(2.15rem,3.6vw,3.1rem)] font-bold tracking-tight text-stone-900 leading-[1.08] [text-wrap:balance]">
              Track every team story from backlog to done.
            </h1>

            <p className="mt-5 text-sm sm:text-base text-stone-700 leading-relaxed max-w-[44ch]">
              Organize upcoming work across Backlog, To Do, In Progress, Review,
              and Done. Drag stories as priorities shift, assign owners, and
              keep deadlines visible in one calm spatial workspace.
            </p>

            {error && (
              <div
                role="alert"
                className="mt-5 w-full rounded-2xl border border-red-300/80 bg-red-50/85 backdrop-blur-md px-3.5 py-2.5 text-sm text-red-900"
              >
                {error}
              </div>
            )}

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onSignIn}
                disabled={isSigningIn}
                className="btn-chromium inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold rounded-full disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                <span>
                  {isSigningIn ? 'Opening Google Sign-In...' : 'Sign in with Google'}
                </span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-8 pt-6 border-t border-stone-900/12 w-full flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-stone-700">
              <span>Drag-and-drop columns</span>
              <span aria-hidden="true" className="text-stone-400">·</span>
              <span>Backlog &amp; bulk table views</span>
              <span aria-hidden="true" className="text-stone-400">·</span>
              <span>Shared team workspaces</span>
            </div>
          </div>

          <div className="lg:col-span-7" aria-hidden="true">
            <div className="glass-panel rounded-3xl p-5">
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-stone-900/10">
                <div className="text-xs font-medium text-stone-700">
                  Workspace / Team Stories
                </div>
                <div className="text-xs font-mono text-stone-600 tabular-nums">
                  5 stories
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {PREVIEW_COLUMNS.map((col) => (
                  <div
                    key={col.name}
                    className="glass-column rounded-2xl p-3 flex flex-col gap-2.5"
                  >
                    <div className="flex items-baseline justify-between px-0.5 pb-1.5 border-b border-stone-900/10">
                      <span className="text-xs font-semibold text-stone-900">
                        {col.name}
                      </span>
                      <span className="font-mono text-[11px] text-stone-600 tabular-nums">
                        {col.count}
                      </span>
                    </div>

                    {col.items.map((item) => (
                      <div
                        key={item.key}
                        className="glass-card rounded-xl p-3"
                      >
                        <div className="flex items-center gap-1.5 text-[11px] mb-1.5">
                          <span className="font-mono text-stone-500 tabular-nums">
                            {item.key}
                          </span>
                          <span className="text-stone-300">·</span>
                          <span
                            className={`inline-flex items-center gap-0.5 font-medium ${
                              item.priority === 'High'
                                ? 'text-red-700'
                                : 'text-amber-700'
                            }`}
                          >
                            {item.priority === 'High' ? (
                              <ArrowUp className="w-2.5 h-2.5" />
                            ) : (
                              <Minus className="w-2.5 h-2.5" />
                            )}
                            {item.priority}
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-stone-900 leading-snug">
                          {item.title}
                        </p>
                        <div className="mt-2.5 pt-2 border-t border-stone-900/8 flex items-center justify-between text-[11px] text-stone-600">
                          <span className="truncate">{item.assignee}</span>
                          <span className="font-mono tabular-nums shrink-0">
                            {item.due}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

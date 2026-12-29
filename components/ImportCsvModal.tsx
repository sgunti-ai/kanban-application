'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { authFetch } from '@/src/lib/firebase.ts';
import type { BoardStage, Story } from '@/src/lib/types.ts';
import {
  IMPORT_FIELDS,
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_STORIES,
  alignCsvRowsToStories,
  autoMapColumns,
  downloadCsvTemplate,
  parseCsvText,
  suggestStageForStatus,
  type ColumnMapping,
  type ImportFieldKey,
  type ParsedCsvData,
} from '@/src/lib/csv-import.ts';

type WizardStep = 'upload' | 'map' | 'preview';

interface ImportCsvModalProps {
  isOpen: boolean;
  stages: BoardStage[];
  onClose: () => void;
  onImported: (created: Story[]) => void;
}

function getPriorityBadgeClass(priority: string | null | undefined): string {
  switch (priority) {
    case 'High':
      return 'bg-rose-500/12 text-rose-800 border-rose-500/20';
    case 'Medium':
      return 'bg-amber-500/12 text-amber-800 border-amber-500/20';
    case 'Low':
      return 'bg-emerald-500/12 text-emerald-800 border-emerald-500/20';
    default:
      return 'bg-stone-900/5 text-stone-600 border-stone-900/10';
  }
}

function ImportCsvModalInner({
  stages,
  onClose,
  onImported,
}: Omit<ImportCsvModalProps, 'isOpen'>) {
  const defaultStageName = stages[0]?.name ?? 'To Do';

  const [step, setStep] = useState<WizardStep>('upload');
  const [fileName, setFileName] = useState<string>('');
  const [parsed, setParsed] = useState<ParsedCsvData | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [fallbackStage, setFallbackStage] = useState<string>(defaultStageName);
  const [stageOverrides, setStageOverrides] = useState<Record<string, string>>(
    {}
  );
  const [isDragging, setIsDragging] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isImporting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isImporting, onClose]);

  const processFile = async (file: File) => {
    setParseError(null);
    setImportError(null);

    const lowerName = file.name.toLowerCase();
    const isCsvMime =
      file.type === 'text/csv' ||
      file.type === 'application/csv' ||
      file.type === 'application/vnd.ms-excel' ||
      file.type === '';
    if (!lowerName.endsWith('.csv') && !isCsvMime) {
      setParseError('Please choose a .csv file exported from your tool.');
      return;
    }

    if (file.size === 0) {
      setParseError('This CSV file appears to be empty.');
      return;
    }

    if (file.size > MAX_IMPORT_FILE_BYTES) {
      setParseError(
        'This file is larger than 2 MB. Split it into smaller batches and try again.'
      );
      return;
    }

    try {
      const text = await file.text();
      const result = parseCsvText(text);
      if (result.headers.length === 0 || result.rows.length === 0) {
        setParseError(
          'No story rows found. Make sure the first row has column headers followed by at least one story.'
        );
        return;
      }

      const autoMapping = autoMapColumns(result.headers);
      setFileName(file.name);
      setParsed(result);
      setMapping(autoMapping);
      setStageOverrides({});
      setStep('map');
    } catch {
      setParseError(
        'Could not read this file. Please re-export it as UTF-8 CSV and try again.'
      );
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processFile(file);
    }
    // Reset input so selecting the same file again still triggers onChange
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processFile(file);
    }
  };

  const distinctStatuses = useMemo((): {
    key: string;
    label: string;
    count: number;
  }[] => {
    if (!parsed || mapping.status === undefined) return [];
    const colIdx = mapping.status;
    const seen = new Map<string, { label: string; count: number }>();
    for (const row of parsed.rows) {
      const raw = (row[colIdx] ?? '').trim();
      if (!raw) continue;
      const key = raw.toLowerCase();
      const existing = seen.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        seen.set(key, { label: raw, count: 1 });
      }
    }
    return Array.from(seen.entries()).map(([key, info]) => ({
      key,
      label: info.label,
      count: info.count,
    }));
  }, [parsed, mapping.status]);

  const resolvedStageMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const item of distinctStatuses) {
      const override = stageOverrides[item.key];
      map[item.key] =
        override && stages.some((s) => s.name === override)
          ? override
          : suggestStageForStatus(item.label, stages, fallbackStage);
    }
    return map;
  }, [distinctStatuses, stageOverrides, stages, fallbackStage]);

  const aligned = useMemo(() => {
    if (!parsed || mapping.title === undefined) {
      return { validStories: [], skippedRows: 0, truncatedRows: 0 };
    }
    return alignCsvRowsToStories(
      parsed.rows,
      mapping,
      resolvedStageMap,
      stages,
      fallbackStage
    );
  }, [parsed, mapping, resolvedStageMap, stages, fallbackStage]);

  const stageCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const story of aligned.validStories) {
      const key = story.status ?? fallbackStage;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return stages
      .map((s) => ({ name: s.name, count: counts.get(s.name) ?? 0 }))
      .filter((item) => item.count > 0);
  }, [aligned.validStories, stages, fallbackStage]);

  const mappedCount = useMemo(
    () =>
      IMPORT_FIELDS.filter((field) => mapping[field.key] !== undefined).length,
    [mapping]
  );

  const handleFieldMappingChange = (field: ImportFieldKey, value: string) => {
    setMapping((prev) => {
      const next = { ...prev };
      if (value === '') {
        delete next[field];
      } else {
        const colIdx = Number(value);
        if (Number.isInteger(colIdx) && colIdx >= 0) {
          next[field] = colIdx;
        }
      }
      return next;
    });
    if (field === 'status') {
      setStageOverrides({});
    }
  };

  const handleSubmitImport = async () => {
    if (aligned.validStories.length === 0 || isImporting) return;
    setIsImporting(true);
    setImportError(null);
    try {
      const res = await authFetch('/api/stories/import', {
        method: 'POST',
        body: JSON.stringify({ stories: aligned.validStories }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error ?? 'Unable to import stories.');
      }
      const created: Story[] = Array.isArray(data.stories) ? data.stories : [];
      onImported(created);
    } catch (err) {
      setImportError(
        err instanceof Error
          ? err.message
          : 'Unable to import stories right now. Please try again.'
      );
    } finally {
      setIsImporting(false);
    }
  };

  const resetFile = () => {
    setParsed(null);
    setFileName('');
    setMapping({});
    setStageOverrides({});
    setParseError(null);
    setImportError(null);
    setStep('upload');
  };

  const steps: { id: WizardStep; label: string }[] = [
    { id: 'upload', label: '1. Upload' },
    { id: 'map', label: '2. Align' },
    { id: 'preview', label: '3. Import' },
  ];

  const canProceedToPreview =
    parsed !== null && mapping.title !== undefined && aligned.validStories.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/35 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-csv-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isImporting) {
          onClose();
        }
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 8 }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        className="glass-modal rounded-[28px] w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden text-stone-900"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-stone-900/10 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="import-csv-title"
                className="text-lg font-bold tracking-tight text-stone-900"
              >
                Import Stories from CSV
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-stone-900/8 text-stone-700 text-[11px] font-medium">
                <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                <span>Admin only</span>
              </span>
            </div>
            <p className="text-xs text-stone-600 mt-1">
              Bring stories from Jira, Linear, Trello, Asana, or spreadsheets
              and align their columns and stages cleanly.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isImporting}
            aria-label="Close import modal"
            className="w-8 h-8 rounded-full flex items-center justify-center text-stone-600 hover:text-stone-900 hover:bg-stone-900/8 transition-colors disabled:opacity-40 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Stepper Bar */}
        <div className="px-6 py-3 border-b border-stone-900/8 flex items-center justify-between gap-3 shrink-0 bg-white/30">
          <div className="spatial-dark-pill inline-flex items-center rounded-full p-1 gap-0.5">
            {steps.map((s) => {
              const isCurrent = step === s.id;
              const isComplete =
                (s.id === 'upload' && parsed !== null) ||
                (s.id === 'map' && step === 'preview');
              return (
                <button
                  key={s.id}
                  type="button"
                  disabled={
                    (s.id === 'map' && !parsed) ||
                    (s.id === 'preview' && !canProceedToPreview) ||
                    isImporting
                  }
                  onClick={() => setStep(s.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-all whitespace-nowrap disabled:opacity-45 cursor-pointer ${
                    isCurrent
                      ? 'bg-stone-950 text-white shadow-sm'
                      : 'text-white/85 hover:text-white'
                  }`}
                >
                  {isComplete && !isCurrent && (
                    <Check className="w-3 h-3" aria-hidden="true" />
                  )}
                  <span>{s.label}</span>
                </button>
              );
            })}
          </div>

          {fileName && (
            <div className="hidden sm:flex items-center gap-2 text-xs text-stone-700 min-w-0">
              <FileSpreadsheet
                className="w-3.5 h-3.5 shrink-0 text-stone-600"
                aria-hidden="true"
              />
              <span className="truncate max-w-[220px] font-medium">
                {fileName}
              </span>
              {parsed && (
                <span className="text-stone-500 font-mono tabular-nums shrink-0">
                  ({parsed.rows.length} rows)
                </span>
              )}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 min-h-0">
          {step === 'upload' && (
            <div className="space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`rounded-2xl border-2 border-dashed p-10 text-center transition-all cursor-pointer ${
                  isDragging
                    ? 'border-stone-900 bg-white/65 scale-[1.005]'
                    : 'border-stone-900/20 bg-white/38 hover:bg-white/55 hover:border-stone-900/35'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <div className="w-12 h-12 rounded-2xl bg-stone-900 text-white flex items-center justify-center mx-auto mb-3 shadow-md">
                  <Upload className="w-5 h-5" aria-hidden="true" />
                </div>
                <p className="text-sm font-semibold text-stone-900">
                  Drop your CSV file here, or click to browse
                </p>
                <p className="text-xs text-stone-600 mt-1">
                  Supports UTF-8 CSV exports up to 2 MB (max{' '}
                  {MAX_IMPORT_STORIES} stories per import)
                </p>
              </div>

              {parseError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-4 py-3 flex items-start gap-2.5 text-xs text-rose-900"
                >
                  <AlertCircle
                    className="w-4 h-4 shrink-0 mt-0.5 text-rose-700"
                    aria-hidden="true"
                  />
                  <span>{parseError}</span>
                </div>
              )}

              <div className="rounded-2xl bg-white/45 border border-stone-900/8 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-stone-900">
                    Need a clean starting template?
                  </p>
                  <p className="text-xs text-stone-600 mt-0.5">
                    Includes columns for Title, Stage, Priority, Sprint, Points,
                    Assignee, Due Date, Subtasks, and Acceptance Criteria.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => downloadCsvTemplate(stages)}
                  className="btn-glass inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download Template</span>
                </button>
              </div>
            </div>
          )}

          {step === 'map' && parsed && (
            <div className="space-y-6">
              {/* Summary Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/45 border border-stone-900/8 px-4 py-2.5 text-xs text-stone-700">
                <span>
                  Detected{' '}
                  <strong className="font-mono tabular-nums text-stone-900">
                    {parsed.headers.length}
                  </strong>{' '}
                  columns and{' '}
                  <strong className="font-mono tabular-nums text-stone-900">
                    {parsed.rows.length}
                  </strong>{' '}
                  rows. Automatically matched{' '}
                  <strong className="font-mono tabular-nums text-stone-900">
                    {mappedCount}
                  </strong>{' '}
                  fields.
                </span>
                <button
                  type="button"
                  onClick={resetFile}
                  className="text-stone-900 font-medium underline underline-offset-2 hover:opacity-75 cursor-pointer"
                >
                  Change file
                </button>
              </div>

              {mapping.title === undefined && (
                <div
                  role="alert"
                  className="rounded-xl bg-amber-500/12 border border-amber-500/30 px-4 py-2.5 flex items-center gap-2 text-xs text-amber-950"
                >
                  <AlertCircle
                    className="w-4 h-4 shrink-0 text-amber-700"
                    aria-hidden="true"
                  />
                  <span>
                    Please map a CSV column to <strong>Title</strong> to
                    continue.
                  </span>
                </div>
              )}

              {/* Column Alignment */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-600 mb-3">
                  Column Alignment
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {IMPORT_FIELDS.map((field) => {
                    const selectedIdx = mapping[field.key];
                    const sampleValue =
                      selectedIdx !== undefined
                        ? (parsed.rows[0]?.[selectedIdx] ?? '').trim()
                        : '';
                    return (
                      <div
                        key={field.key}
                        className="rounded-xl bg-white/48 border border-stone-900/10 p-3 flex flex-col gap-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor={`map-${field.key}`}
                            className="text-xs font-semibold text-stone-900"
                          >
                            {field.label}
                            {field.required && (
                              <span className="text-rose-600 ml-0.5">*</span>
                            )}
                          </label>
                          <span className="text-[11px] text-stone-500 truncate">
                            {field.hint}
                          </span>
                        </div>
                        <select
                          id={`map-${field.key}`}
                          value={
                            selectedIdx !== undefined ? String(selectedIdx) : ''
                          }
                          onChange={(e) =>
                            handleFieldMappingChange(field.key, e.target.value)
                          }
                          className="glass-input rounded-lg px-2.5 py-1.5 text-xs text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-900/20"
                        >
                          <option value="">Skip this field</option>
                          {parsed.headers.map((header, idx) => (
                            <option key={`${header}-${idx}`} value={String(idx)}>
                              {header}
                            </option>
                          ))}
                        </select>
                        {selectedIdx !== undefined && (
                          <p className="text-[11px] text-stone-600 truncate">
                            Sample:{' '}
                            <span className="font-medium text-stone-800">
                              {sampleValue || '(blank)'}
                            </span>
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Default Stage & Stage Value Alignment */}
              <div className="rounded-2xl bg-white/45 border border-stone-900/10 p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-600">
                      Workflow Stage Alignment
                    </h3>
                    <p className="text-xs text-stone-600 mt-0.5">
                      Match status labels from your previous tool to this
                      board&apos;s stages.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <label
                      htmlFor="import-default-stage"
                      className="text-xs text-stone-700 whitespace-nowrap"
                    >
                      Fallback stage:
                    </label>
                    <select
                      id="import-default-stage"
                      value={fallbackStage}
                      onChange={(e) => setFallbackStage(e.target.value)}
                      className="glass-input rounded-lg px-2.5 py-1.5 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-900/20"
                    >
                      {stages.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {distinctStatuses.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    {distinctStatuses.map((item) => (
                      <div
                        key={item.key}
                        className="flex items-center justify-between gap-2 rounded-lg bg-white/60 border border-stone-900/8 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-stone-900 truncate">
                            {item.label}
                          </p>
                          <p className="text-[11px] text-stone-500 font-mono tabular-nums">
                            {item.count} {item.count === 1 ? 'row' : 'rows'}
                          </p>
                        </div>
                        <select
                          aria-label={`Map status ${item.label}`}
                          value={resolvedStageMap[item.key] ?? fallbackStage}
                          onChange={(e) =>
                            setStageOverrides((prev) => ({
                              ...prev,
                              [item.key]: e.target.value,
                            }))
                          }
                          className="glass-input rounded-lg px-2 py-1 text-xs font-medium text-stone-900 max-w-[160px] shrink-0 focus:outline-none focus:ring-2 focus:ring-stone-900/20"
                        >
                          {stages.map((s) => (
                            <option key={s.id} value={s.name}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-stone-600">
                    No status column mapped — all imported stories will be
                    placed in <strong>{fallbackStage}</strong>.
                  </p>
                )}
              </div>
            </div>
          )}

          {step === 'preview' && (
            <div className="space-y-4">
              {/* Preview Summary Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl bg-white/55 border border-stone-900/8 p-3">
                  <p className="text-[11px] font-medium text-stone-600">
                    Ready to Import
                  </p>
                  <p className="text-xl font-bold font-mono tabular-nums text-stone-900 mt-0.5">
                    {aligned.validStories.length}
                  </p>
                </div>
                <div className="rounded-xl bg-white/55 border border-stone-900/8 p-3">
                  <p className="text-[11px] font-medium text-stone-600">
                    Skipped (No Title)
                  </p>
                  <p className="text-xl font-bold font-mono tabular-nums text-stone-900 mt-0.5">
                    {aligned.skippedRows}
                  </p>
                </div>
                <div className="rounded-xl bg-white/55 border border-stone-900/8 p-3">
                  <p className="text-[11px] font-medium text-stone-600">
                    Over {MAX_IMPORT_STORIES} Cap
                  </p>
                  <p className="text-xl font-bold font-mono tabular-nums text-stone-900 mt-0.5">
                    {aligned.truncatedRows}
                  </p>
                </div>
                <div className="rounded-xl bg-white/55 border border-stone-900/8 p-3">
                  <p className="text-[11px] font-medium text-stone-600">
                    Target Stages
                  </p>
                  <p className="text-xl font-bold font-mono tabular-nums text-stone-900 mt-0.5">
                    {stageCounts.length}
                  </p>
                </div>
              </div>

              {stageCounts.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {stageCounts.map((item) => (
                    <span
                      key={item.name}
                      className="inline-flex items-center gap-1.5 rounded-full bg-white/60 border border-stone-900/10 px-3 py-1 text-stone-800"
                    >
                      <span className="font-medium">{item.name}</span>
                      <span className="font-mono tabular-nums text-stone-500">
                        {item.count}
                      </span>
                    </span>
                  ))}
                </div>
              )}

              {aligned.truncatedRows > 0 && (
                <div className="rounded-xl bg-amber-500/12 border border-amber-500/30 px-4 py-2.5 flex items-center gap-2 text-xs text-amber-950">
                  <AlertCircle
                    className="w-4 h-4 shrink-0 text-amber-700"
                    aria-hidden="true"
                  />
                  <span>
                    Only the first {MAX_IMPORT_STORIES} valid stories will be
                    imported in this batch. Upload the remaining{' '}
                    {aligned.truncatedRows} rows in a second import.
                  </span>
                </div>
              )}

              {importError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-4 py-3 flex items-start gap-2.5 text-xs text-rose-900"
                >
                  <AlertCircle
                    className="w-4 h-4 shrink-0 mt-0.5 text-rose-700"
                    aria-hidden="true"
                  />
                  <span>{importError}</span>
                </div>
              )}

              {/* Preview Table */}
              <div className="rounded-2xl border border-stone-900/10 bg-white/50 overflow-hidden">
                <div className="overflow-x-auto max-h-[300px]">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="sticky top-0 bg-stone-100/95 backdrop-blur-sm border-b border-stone-900/10 text-stone-600">
                      <tr>
                        <th className="py-2.5 px-3 font-semibold">Title</th>
                        <th className="py-2.5 px-3 font-semibold">Stage</th>
                        <th className="py-2.5 px-3 font-semibold">Priority</th>
                        <th className="py-2.5 px-3 font-semibold">Sprint</th>
                        <th className="py-2.5 px-3 font-semibold text-right">
                          Pts
                        </th>
                        <th className="py-2.5 px-3 font-semibold">Assignee</th>
                        <th className="py-2.5 px-3 font-semibold">Due</th>
                        <th className="py-2.5 px-3 font-semibold text-right">
                          Tasks
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-900/6">
                      {aligned.validStories.slice(0, 50).map((story, idx) => (
                        <tr
                          key={`${story.title}-${idx}`}
                          className="hover:bg-white/60 transition-colors"
                        >
                          <td className="py-2 px-3 font-medium text-stone-900 max-w-[220px] truncate">
                            {story.title}
                          </td>
                          <td className="py-2 px-3 text-stone-700 whitespace-nowrap">
                            {story.status}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            {story.priority ? (
                              <span
                                className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getPriorityBadgeClass(story.priority)}`}
                              >
                                {story.priority}
                              </span>
                            ) : (
                              <span className="text-stone-400">—</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-stone-700 whitespace-nowrap">
                            {story.sprint || (
                              <span className="text-stone-500 italic">
                                Backlog
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-stone-800 whitespace-nowrap">
                            {story.storyPoints ?? '—'}
                          </td>
                          <td className="py-2 px-3 text-stone-700 max-w-[140px] truncate">
                            {story.assignee || '—'}
                          </td>
                          <td className="py-2 px-3 font-mono tabular-nums text-stone-600 whitespace-nowrap">
                            {story.dueDate || '—'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-stone-600 whitespace-nowrap">
                            {story.subtasks?.length ?? 0}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {aligned.validStories.length > 50 && (
                  <div className="px-3 py-2 border-t border-stone-900/8 text-[11px] text-stone-600 bg-white/40">
                    Showing first 50 of {aligned.validStories.length} aligned
                    stories. All {aligned.validStories.length} will be imported.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-stone-900/10 flex items-center justify-between gap-3 shrink-0 bg-white/30">
          <div>
            {step === 'upload' && (
              <button
                type="button"
                onClick={onClose}
                className="btn-glass px-4 py-2 rounded-full text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
            )}
            {step === 'map' && (
              <button
                type="button"
                onClick={() => setStep('upload')}
                className="btn-glass inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Back</span>
              </button>
            )}
            {step === 'preview' && (
              <button
                type="button"
                disabled={isImporting}
                onClick={() => setStep('map')}
                className="btn-glass inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium disabled:opacity-45 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Edit Alignment</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {step === 'map' && (
              <button
                type="button"
                disabled={!canProceedToPreview}
                onClick={() => setStep('preview')}
                className="btn-chromium inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                <span>Preview {aligned.validStories.length} Stories</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}

            {step === 'preview' && (
              <button
                type="button"
                disabled={aligned.validStories.length === 0 || isImporting}
                onClick={() => void handleSubmitImport()}
                className="btn-chromium inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-xs font-semibold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                {isImporting ? (
                  <>
                    <Loader2
                      className="w-3.5 h-3.5 animate-spin"
                      aria-hidden="true"
                    />
                    <span>Importing...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      Import {aligned.validStories.length}{' '}
                      {aligned.validStories.length === 1 ? 'Story' : 'Stories'}
                    </span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}

export default function ImportCsvModal({
  isOpen,
  stages,
  onClose,
  onImported,
}: ImportCsvModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <ImportCsvModalInner
          key="import-csv-modal"
          stages={stages}
          onClose={onClose}
          onImported={onImported}
        />
      )}
    </AnimatePresence>
  );
}

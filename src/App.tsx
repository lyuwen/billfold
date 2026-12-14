import { useEffect, useMemo, useRef, useState } from 'react';
import type { ArchiveRecord, ArchiveTemplate, SaveStatus } from './types';
import { AppHeader, NoLocalStorageBanner } from './components/AppHeader';
import { RecordList } from './components/RecordList';
import { RecordEditor } from './components/RecordEditor';
import { ExportDialog } from './components/ExportDialog';
import { TemplateDialog } from './components/TemplateDialog';
import { deleteRecord, loadRecords, putRecord } from './lib/db';
import { createId } from './lib/id';
import { isRecordEmpty } from './lib/naming';
import { loadStoredTemplate, saveStoredTemplate } from './lib/template';

type View = { name: 'list' } | { name: 'editor'; id: string };
type ToastTone = 'success' | 'warning' | 'error';

interface ToastState {
  id: number;
  message: string;
  tone: ToastTone;
}

function createBlankRecord(): ArchiveRecord {
  const timestamp = Date.now();
  return {
    id: createId('rec'),
    campus: '',
    platform: '',
    company: '',
    product: '',
    invoiceType: '',
    attachments: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function uniqueLimited(values: string[], limit = 8): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const clean = value.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    result.push(clean);
    if (result.length >= limit) break;
  }
  return result;
}

export default function App() {
  const [records, setRecords] = useState<ArchiveRecord[]>([]);
  const recordsRef = useRef<ArchiveRecord[]>([]);
  const [view, setView] = useState<View>({ name: 'list' });
  const [loaded, setLoaded] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('loading');
  const [storageError, setStorageError] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [template, setTemplate] = useState<ArchiveTemplate>(() => loadStoredTemplate());

  const storageAvailableRef = useRef(true);
  const dirtyIdsRef = useRef<Set<string>>(new Set());
  const flushTimerRef = useRef<number | null>(null);
  const flushDirtyRef = useRef<() => Promise<void>>(async () => {});
  const toastTimerRef = useRef<number | null>(null);

  const commitRecords = (next: ArchiveRecord[]) => {
    recordsRef.current = next;
    setRecords(next);
  };

  const scheduleFlush = (delay = 360) => {
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
    }
    flushTimerRef.current = window.setTimeout(() => {
      flushTimerRef.current = null;
      void flushDirtyRef.current();
    }, delay);
  };

  const flushDirty = async () => {
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    if (!storageAvailableRef.current) {
      setSaveStatus('unavailable');
      return;
    }
    if (dirtyIdsRef.current.size === 0) return;

    const ids = Array.from(dirtyIdsRef.current);
    dirtyIdsRef.current.clear();
    setSaveStatus('saving');
    try {
      for (const id of ids) {
        const record = recordsRef.current.find((item) => item.id === id);
        if (!record || isRecordEmpty(record)) {
          await deleteRecord(id);
        } else {
          await putRecord(record);
        }
      }
      if (dirtyIdsRef.current.size > 0) {
        setSaveStatus('saving');
        scheduleFlush();
      } else {
        setSaveStatus('saved');
        setStorageError(null);
      }
    } catch {
      setSaveStatus('error');
      setStorageError(
        '保存到本机失败，可能是浏览器存储空间不足。请先导出压缩包备份，再清理浏览器存储空间。',
      );
      for (const id of ids) dirtyIdsRef.current.add(id);
    }
  };
  flushDirtyRef.current = flushDirty;

  const updateRecord = (
    id: string,
    updater: (record: ArchiveRecord) => ArchiveRecord,
  ) => {
    const current = recordsRef.current.find((record) => record.id === id);
    if (!current) return;
    const next: ArchiveRecord = {
      ...updater(current),
      id: current.id,
      createdAt: current.createdAt,
      updatedAt: Date.now(),
    };
    commitRecords(recordsRef.current.map((record) => (record.id === id ? next : record)));
    if (!storageAvailableRef.current) {
      setSaveStatus('unavailable');
      return;
    }
    dirtyIdsRef.current.add(id);
    setSaveStatus('saving');
    scheduleFlush();
  };

  const navigate = (next: View) => {
    setView(next);
    setExportOpen(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const notify = (message: string, tone: ToastTone = 'success') => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    const id = Date.now();
    setToast({ id, message, tone });
    toastTimerRef.current = window.setTimeout(
      () => {
        setToast((current) => (current?.id === id ? null : current));
      },
      tone === 'error' ? 5000 : 3200,
    );
  };

  useEffect(() => {
    let cancelled = false;
    loadRecords()
      .then((result) => {
        if (cancelled) return;
        const visible = result.records
          .map((record) => ({
            ...record,
            // Records created before invoice types existed are migrated in place.
            invoiceType: record.invoiceType ?? '',
          }))
          .filter((record) => !isRecordEmpty(record))
          .sort((a, b) => b.createdAt - a.createdAt);
        storageAvailableRef.current = result.available;
        commitRecords(visible);
        setSaveStatus(result.available ? 'saved' : 'unavailable');
        if (!result.available) {
          setStorageError(
            '无法使用本机存储，关闭或刷新页面后内容不会保留。请检查浏览器的隐私模式与存储空间。',
          );
        }
        setLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        storageAvailableRef.current = false;
        setSaveStatus('unavailable');
        setStorageError('无法使用本机存储，关闭或刷新页面后内容不会保留。');
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const handlePageHide = () => {
      if (dirtyIdsRef.current.size > 0 && storageAvailableRef.current) {
        void flushDirtyRef.current();
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') handlePageHide();
    };
    window.addEventListener('pagehide', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (flushTimerRef.current !== null) window.clearTimeout(flushTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    // The app keeps navigation in React state, so the in-page view can never be
    // reset by a hash/history round-trip on mobile browsers.
    if (window.location.hash) {
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}`,
      );
    }
  }, []);

  useEffect(() => {
    if (!loaded || view.name !== 'list') return;
    const empties = recordsRef.current.filter((record) => isRecordEmpty(record));
    if (empties.length === 0) return;
    const ids = new Set(empties.map((record) => record.id));
    commitRecords(recordsRef.current.filter((record) => !ids.has(record.id)));
    if (storageAvailableRef.current) {
      for (const id of ids) dirtyIdsRef.current.add(id);
      setSaveStatus('saving');
      scheduleFlush();
    }
  }, [loaded, view.name]);

  useEffect(() => {
    if (view.name === 'editor') {
      const record = recordsRef.current.find((item) => item.id === view.id);
      const label = record?.company.trim() || record?.product.trim();
      document.title = label ? `${label} · 票序` : '归档编辑 · 票序';
    } else {
      document.title = '票序 · 发票材料归档';
    }
  }, [view, records]);

  const suggestions = useMemo(
    () => ({
      campuses: uniqueLimited(records.map((record) => record.campus)),
      companies: uniqueLimited(records.map((record) => record.company)),
      products: uniqueLimited(records.map((record) => record.product)),
    }),
    [records],
  );

  const handleNewRecord = () => {
    const blank = createBlankRecord();
    commitRecords([blank, ...recordsRef.current]);
    navigate({ name: 'editor', id: blank.id });
  };

  const handleDeleteRecord = (id: string) => {
    commitRecords(recordsRef.current.filter((record) => record.id !== id));
    if (storageAvailableRef.current) {
      dirtyIdsRef.current.add(id);
      setSaveStatus('saving');
      scheduleFlush();
    }
    if (view.name === 'editor' && view.id === id) {
      navigate({ name: 'list' });
    }
  };

  const handleApplyTemplate = (next: ArchiveTemplate) => {
    setTemplate(next);
    let stored = true;
    try {
      saveStoredTemplate(next);
    } catch {
      stored = false;
    }
    setTemplateOpen(false);
    if (stored) notify('模板已保存并应用', 'success');
    else notify('模板已应用，但无法保存到本机，刷新后会恢复默认', 'error');
  };

  const activeRecord =
    view.name === 'editor'
      ? records.find((record) => record.id === view.id) ?? null
      : null;

  if (!loaded) {
    return (
      <div className="loading-screen" role="status">
        <span className="loading-mark">票序</span>
        <span className="loading-text">正在载入…</span>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <AppHeader
        mode={view.name}
        saveStatus={saveStatus}
        onHome={() => navigate({ name: 'list' })}
        onNew={handleNewRecord}
        onExport={() => setExportOpen(true)}
        onTemplate={() => setTemplateOpen(true)}
        hasRecords={records.length > 0}
      />
      <NoLocalStorageBanner storageError={storageError} />
      <main className="app-main">
        {view.name === 'list' ? (
          <RecordList
            records={records}
            template={template}
            onNew={handleNewRecord}
            onOpen={(id) => navigate({ name: 'editor', id })}
            onDelete={handleDeleteRecord}
          />
        ) : activeRecord ? (
          <RecordEditor
            record={activeRecord}
            template={template}
            onUpdate={(updater) => updateRecord(activeRecord.id, updater)}
            onBack={() => navigate({ name: 'list' })}
            onDelete={() => handleDeleteRecord(activeRecord.id)}
            onNewRecord={handleNewRecord}
            suggestions={suggestions}
            notify={notify}
          />
        ) : (
          <div className="missing-record">
            <p>这条归档已经不存在。</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate({ name: 'list' })}
            >
              返回列表
            </button>
          </div>
        )}
      </main>

      {exportOpen && (
        <ExportDialog
          records={records}
          template={template}
          onClose={() => setExportOpen(false)}
          onEditRecord={(recordId) => {
            setExportOpen(false);
            navigate({ name: 'editor', id: recordId });
          }}
          onExported={(summary) =>
            notify(
              `已导出 ${summary.recordCount} 条归档，共 ${summary.fileCount} 个文件`,
              'success',
            )
          }
        />
      )}

      {templateOpen && (
        <TemplateDialog
          template={template}
          onClose={() => setTemplateOpen(false)}
          onApply={handleApplyTemplate}
        />
      )}

      {toast && (
        <div className={`toast toast--${toast.tone}`} role="status" aria-live="polite">
          <span>{toast.message}</span>
          <button
            type="button"
            className="toast-close"
            onClick={() => setToast(null)}
            aria-label="关闭提示"
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}

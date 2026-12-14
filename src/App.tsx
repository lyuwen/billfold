import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CircleAlert,
  CircleCheck,
  Info,
  LoaderCircle,
  X,
} from 'lucide-react';
import type { ArchiveRecord, SaveStatus } from './types';
import { AppHeader, NoLocalStorageBanner } from './components/AppHeader';
import { RecordList } from './components/RecordList';
import { RecordEditor } from './components/RecordEditor';
import { ExportDialog } from './components/ExportDialog';
import { deleteRecord, loadRecords, putRecord } from './lib/db';
import { createId } from './lib/id';
import { isRecordEmpty } from './lib/naming';

type Route = { name: 'list' } | { name: 'editor'; id: string };
type ToastTone = 'success' | 'warning' | 'error';

interface ToastState {
  id: number;
  message: string;
  tone: ToastTone;
}

const EDITOR_PREFIX = '#/record/';

function parseRoute(): Route {
  const hash = window.location.hash;
  if (hash.startsWith(EDITOR_PREFIX)) {
    const rawId = hash.slice(EDITOR_PREFIX.length);
    try {
      const id = decodeURIComponent(rawId);
      if (id) return { name: 'editor', id };
    } catch {
      // Ignore a malformed hash and fall back to the list.
    }
  }
  return { name: 'list' };
}

function createBlankRecord(): ArchiveRecord {
  const timestamp = Date.now();
  return {
    id: createId('rec'),
    campus: '',
    platform: '',
    company: '',
    product: '',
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
  const [route, setRoute] = useState<Route>(() => parseRoute());
  const [loaded, setLoaded] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('loading');
  const [storageError, setStorageError] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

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
    if (dirtyIdsRef.current.size === 0) {
      return;
    }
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

  const navigate = (next: Route) => {
    const nextHash =
      next.name === 'editor' ? `${EDITOR_PREFIX}${encodeURIComponent(next.id)}` : '#/';
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
    setRoute(next);
    setExportOpen(false);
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
        const currentRoute = parseRoute();
        setRoute(currentRoute);
        if (currentRoute.name === 'editor' && !visible.some((record) => record.id === currentRoute.id)) {
          window.history.replaceState(null, '', '#/');
          setRoute({ name: 'list' });
        }
      })
      .catch(() => {
        if (cancelled) return;
        storageAvailableRef.current = false;
        setSaveStatus('unavailable');
        setStorageError('无法使用本机存储，关闭或刷新页面后内容不会保留。');
        setLoaded(true);
        setRoute({ name: 'list' });
        window.history.replaceState(null, '', '#/');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const handleHashChange = () => setRoute(parseRoute());
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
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

  const routeKey = route.name === 'editor' ? route.id : 'list';

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    setExportOpen(false);
  }, [routeKey]);

  useEffect(() => {
    if (!loaded) return;
    if (
      route.name === 'editor' &&
      !recordsRef.current.some((record) => record.id === route.id)
    ) {
      window.history.replaceState(null, '', '#/');
      setRoute({ name: 'list' });
    }
  }, [loaded, route, records]);

  useEffect(() => {
    if (!loaded || route.name !== 'list') return;
    const empties = recordsRef.current.filter((record) => isRecordEmpty(record));
    if (empties.length === 0) return;
    const ids = new Set(empties.map((record) => record.id));
    commitRecords(recordsRef.current.filter((record) => !ids.has(record.id)));
    if (storageAvailableRef.current) {
      for (const id of ids) dirtyIdsRef.current.add(id);
      setSaveStatus('saving');
      scheduleFlush();
    }
  }, [loaded, route.name]);

  useEffect(() => {
    if (route.name === 'editor') {
      const record = recordsRef.current.find((item) => item.id === route.id);
      const label = record?.company.trim() || record?.product.trim();
      document.title = label ? `${label} · 票序` : '归档编辑 · 票序';
    } else {
      document.title = '票序 · 发票材料归档';
    }
  }, [route, records]);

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
    navigate({ name: 'list' });
    notify('已删除归档', 'success');
  };

  const activeRecord =
    route.name === 'editor'
      ? records.find((record) => record.id === route.id) ?? null
      : null;

  if (!loaded) {
    return (
      <div className="app-shell">
        <div className="loading-screen" role="status">
          <span className="loading-mark">票序</span>
          <LoaderCircle size={22} className="spin" aria-hidden="true" />
          <p>正在打开本机归档…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <AppHeader
        mode={route.name}
        saveStatus={saveStatus}
        onHome={() => navigate({ name: 'list' })}
        onExport={() => setExportOpen(true)}
        hasRecords={records.length > 0}
      />
      <NoLocalStorageBanner storageError={storageError} />
      <main className="app-main">
        {route.name === 'list' ? (
          <RecordList
            records={records}
            onNew={handleNewRecord}
            onExport={() => setExportOpen(true)}
          />
        ) : activeRecord ? (
          <RecordEditor
            record={activeRecord}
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
            <button type="button" className="btn btn-primary" onClick={() => navigate({ name: 'list' })}>
              返回归档
            </button>
          </div>
        )}
      </main>

      {exportOpen && (
        <ExportDialog
          records={records}
          onClose={() => setExportOpen(false)}
          onEditRecord={(recordId) => {
            setExportOpen(false);
            navigate({ name: 'editor', id: recordId });
          }}
          onExported={(summary) =>
            notify(
              `已打包下载 ${summary.recordCount} 条归档，共 ${summary.fileCount} 个文件`,
              'success',
            )
          }
        />
      )}

      {toast && (
        <div className={`toast toast--${toast.tone}`} role="status" aria-live="polite">
          {toast.tone === 'success' ? (
            <CircleCheck size={18} aria-hidden="true" />
          ) : toast.tone === 'warning' ? (
            <Info size={18} aria-hidden="true" />
          ) : (
            <CircleAlert size={18} aria-hidden="true" />
          )}
          <span>{toast.message}</span>
          <button
            type="button"
            className="toast-close"
            onClick={() => setToast(null)}
            aria-label="关闭提示"
          >
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}

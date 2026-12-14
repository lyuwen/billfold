import type { SaveStatus } from '../types';

interface AppHeaderProps {
  mode: 'list' | 'editor';
  saveStatus: SaveStatus;
  onHome: () => void;
  onNew: () => void;
  onExport: () => void;
  onTemplate: () => void;
  hasRecords: boolean;
}

const SAVE_COPY: Record<SaveStatus, string> = {
  loading: '载入中',
  saving: '保存中',
  saved: '已保存',
  error: '保存失败',
  unavailable: '仅本次会话',
};

export function AppHeader({
  mode,
  saveStatus,
  onHome,
  onNew,
  onExport,
  onTemplate,
  hasRecords,
}: AppHeaderProps) {
  return (
    <header className="app-header">
      <div className="app-header-inner">
        <button
          type="button"
          className="brand"
          onClick={onHome}
          aria-label="票序，返回归档列表"
        >
          票序
        </button>
        <div className="app-header-actions">
          <button
            type="button"
            className="link-button header-link"
            onClick={onTemplate}
          >
            模板设置
          </button>
          <span className={`save-status save-status--${saveStatus}`}>{SAVE_COPY[saveStatus]}</span>
          {mode === 'list' && (
            <>
              <button type="button" className="btn btn-sm btn-secondary" onClick={onNew}>
                新建归档
              </button>
              {hasRecords && (
                <button type="button" className="btn btn-sm btn-primary" onClick={onExport}>
                  导出压缩包
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export function NoLocalStorageBanner({ storageError }: { storageError: string | null }) {
  if (!storageError) return null;
  return (
    <div className="storage-banner" role="alert">
      {storageError}
    </div>
  );
}

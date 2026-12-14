import { Check, CloudOff, FolderArchive, HardDrive, LoaderCircle, TriangleAlert } from 'lucide-react';
import type { SaveStatus } from '../types';

interface AppHeaderProps {
  mode: 'list' | 'editor';
  saveStatus: SaveStatus;
  onHome: () => void;
  onExport: () => void;
  hasRecords: boolean;
}

const SAVE_COPY: Record<SaveStatus, string> = {
  loading: '载入中',
  saving: '保存中',
  saved: '已存本机',
  error: '保存失败',
  unavailable: '仅本次会话',
};

function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <svg viewBox="0 0 40 40" role="presentation">
        <rect width="40" height="40" rx="11" fill="currentColor" />
        <path d="M12.5 9.5h10.2l5.3 5.3v14.7a2.5 2.5 0 0 1-2.5 2.5h-13a2.5 2.5 0 0 1-2.5-2.5v-17.5a2.5 2.5 0 0 1 2.5-2.5Z" fill="#fbf6eb" />
        <path d="M22.7 9.5v5.3h5.3" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />
        <path d="M14.5 19.2h10.5M14.5 23.4h10.5M14.5 27.6h6" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        <circle cx="27" cy="28" r="5.6" fill="#c6462f" />
        <path d="m24.8 28 1.5 1.5 2.9-3.1" fill="none" stroke="#fff8ec" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

function SaveState({ saveStatus }: { saveStatus: SaveStatus }) {
  let icon = <Check size={14} aria-hidden="true" />;
  if (saveStatus === 'saving' || saveStatus === 'loading') {
    icon = <LoaderCircle size={14} className="spin" aria-hidden="true" />;
  } else if (saveStatus === 'error') {
    icon = <TriangleAlert size={14} aria-hidden="true" />;
  } else if (saveStatus === 'unavailable') {
    icon = <HardDrive size={14} aria-hidden="true" />;
  } else if (saveStatus === 'saved') {
    icon = <Check size={14} aria-hidden="true" />;
  }
  return (
    <span className={`save-pill save-pill--${saveStatus}`} title="文件仅保存在当前浏览器中">
      {icon}
      <span>{SAVE_COPY[saveStatus]}</span>
    </span>
  );
}

export function AppHeader({ mode, saveStatus, onHome, onExport, hasRecords }: AppHeaderProps) {
  return (
    <header className="app-header">
      <div className="app-header-inner">
        <button type="button" className="brand" onClick={onHome} aria-label="票序，返回归档首页">
          <BrandMark />
          <span className="brand-text">
            <span className="brand-name">票序</span>
            <span className="brand-tag">票据材料归档</span>
          </span>
        </button>
        <div className="app-header-actions">
          <SaveState saveStatus={saveStatus} />
          {mode === 'list' && hasRecords && (
            <button type="button" className="btn btn-export" onClick={onExport} aria-label="导出压缩包">
              <FolderArchive size={17} aria-hidden="true" />
              <span>导出压缩包</span>
            </button>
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
      <CloudOff size={17} aria-hidden="true" />
      <span>{storageError}</span>
    </div>
  );
}

import { useMemo, useState } from 'react';
import JSZip from 'jszip';
import {
  ArrowRight,
  CircleAlert,
  Download,
  FileText,
  LoaderCircle,
  TriangleAlert,
} from 'lucide-react';
import type { ArchiveRecord } from '../types';
import { Modal } from './Modal';
import { buildExportPlan } from '../lib/export-plan';
import { downloadBlob, formatZipStamp } from '../lib/files';

interface ExportDialogProps {
  records: ArchiveRecord[];
  onClose: () => void;
  onEditRecord: (recordId: string) => void;
  onExported: (summary: { recordCount: number; fileCount: number; zipName: string }) => void;
}

export function ExportDialog({
  records,
  onClose,
  onEditRecord,
  onExported,
}: ExportDialogProps) {
  const plan = useMemo(() => buildExportPlan(records), [records]);
  const zipName = useMemo(() => `票序归档_${formatZipStamp()}.zip`, []);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requestClose = () => {
    if (exporting) return;
    onClose();
  };

  const handleExport = async () => {
    if (exporting || plan.files.length === 0) return;
    setExporting(true);
    setError(null);
    try {
      const zip = new JSZip();
      for (const file of plan.files) {
        // Images and PDFs are already compressed; storing them keeps the
        // browser responsive when a batch contains large scans.
        zip.file(file.fileName, file.blob);
      }
      const blob = await zip.generateAsync({
        type: 'blob',
        mimeType: 'application/zip',
        compression: 'STORE',
      });
      downloadBlob(blob, zipName);
      const summary = {
        recordCount: plan.records.length,
        fileCount: plan.files.length,
        zipName,
      };
      onExported(summary);
      onClose();
    } catch {
      setError('打包时出错了，可能是浏览器内存不足。请删除部分文件后重试。');
      setExporting(false);
    }
  };

  const exportableRecords = plan.records.length;
  const skippedRecords = plan.skipped.length;

  return (
    <Modal
      onClose={requestClose}
      title="导出压缩包"
      description="检查文件清单；打包后每个文件都按规则命名，放在压缩包根目录，不再逐级建文件夹。"
      size="wide"
      closeOnBackdrop={!exporting}
      closeOnEscape={!exporting}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={requestClose} disabled={exporting}>
            取消
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleExport}
            disabled={exporting || plan.files.length === 0}
          >
            {exporting ? (
              <LoaderCircle size={17} className="spin" aria-hidden="true" />
            ) : (
              <Download size={17} aria-hidden="true" />
            )}
            {exporting ? '正在打包…' : '打包并下载'}
            {!exporting && plan.files.length > 0 && (
              <span className="button-count">· {plan.files.length} 个文件</span>
            )}
          </button>
        </>
      }
    >
      <div className="export-summary">
        <div className="export-summary-item">
          <span>完整归档</span>
          <strong>{exportableRecords}</strong>
          <small>条</small>
        </div>
        <div className="export-summary-item">
          <span>文件</span>
          <strong>{plan.files.length}</strong>
          <small>个</small>
        </div>
        <div className={`export-summary-item ${skippedRecords > 0 ? 'is-warning' : ''}`}>
          <span>待完善（不导出）</span>
          <strong>{skippedRecords}</strong>
          <small>条</small>
        </div>
        <div className="export-summary-name">
          <span>压缩包名称</span>
          <code>{zipName}</code>
        </div>
      </div>

      {skippedRecords > 0 && (
        <div className="export-notice export-notice--warning">
          <CircleAlert size={18} aria-hidden="true" />
          <div>
            <strong>以下 {skippedRecords} 条归档还没完成，不会放进压缩包</strong>
            <ul className="export-skipped-list">
              {plan.skipped.map((item) => (
                <li key={item.recordId}>
                  <div>
                    <span>{item.title}</span>
                    <small>{item.issues.join('；')}</small>
                  </div>
                  <button type="button" className="text-button" onClick={() => onEditRecord(item.recordId)}>
                    去完善
                    <ArrowRight size={14} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {plan.renamedCount > 0 && (
        <p className="export-notice export-notice--info">
          <TriangleAlert size={17} aria-hidden="true" />
          有 {plan.renamedCount} 个文件重名，已自动在文件名后追加 (2) 等序号，避免覆盖。
        </p>
      )}

      {plan.files.length > 0 ? (
        <div className="export-preview">
          <div className="export-preview-head">
            <span>文件清单</span>
            <span>{plan.files.length} 个文件</span>
          </div>
          <div className="export-preview-body">
            {plan.records.map((record) => (
              <section className="export-record" key={record.recordId}>
                <header>
                  <span>{record.title}</span>
                  <small>{record.files.length} 个文件</small>
                </header>
                <ul>
                  {record.files.map((file) => (
                    <li key={file.attachmentId}>
                      <FileText size={14} aria-hidden="true" />
                      <code>{file.fileName}</code>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      ) : (
        <div className="export-empty">
          <FileText size={28} aria-hidden="true" />
          <p>还没有可以导出的完整归档。填好基础信息并添加发票后，这里会出现文件清单。</p>
        </div>
      )}

      {error && (
        <p className="inline-error" role="alert">
          <TriangleAlert size={16} aria-hidden="true" />
          {error}
        </p>
      )}
    </Modal>
  );
}

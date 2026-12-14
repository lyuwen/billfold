import { useMemo, useState } from 'react';
import JSZip from 'jszip';
import type { ArchiveRecord, ArchiveTemplate } from '../types';
import { Modal } from './Modal';
import { buildExportPlan } from '../lib/export-plan';
import { downloadBlob, formatZipStamp } from '../lib/files';

interface ExportDialogProps {
  records: ArchiveRecord[];
  template: ArchiveTemplate;
  onClose: () => void;
  onEditRecord: (recordId: string) => void;
  onExported: (summary: { recordCount: number; fileCount: number; zipName: string }) => void;
}

export function ExportDialog({
  records,
  template,
  onClose,
  onEditRecord,
  onExported,
}: ExportDialogProps) {
  const plan = useMemo(
    () => buildExportPlan(records, template),
    [records, template],
  );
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
      onExported({
        recordCount: plan.records.length,
        fileCount: plan.files.length,
        zipName,
      });
      onClose();
    } catch {
      setError('打包时出错了，可能是浏览器内存不足。请删除部分文件后重试。');
      setExporting(false);
    }
  };

  const skippedRecords = plan.skipped.length;

  return (
    <Modal
      onClose={requestClose}
      title="导出压缩包"
      description={`使用模板「${template.name || '自定义模板'}」命名，所有文件放在压缩包根目录。`}
      size="wide"
      closeOnBackdrop={!exporting}
      closeOnEscape={!exporting}
      footer={
        <>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={requestClose}
            disabled={exporting}
          >
            取消
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleExport}
            disabled={exporting || plan.files.length === 0}
          >
            {exporting ? '正在打包…' : '导出压缩包'}
            {!exporting && plan.files.length > 0 && (
              <span className="button-count">（{plan.files.length} 个文件）</span>
            )}
          </button>
        </>
      }
    >
      <div className="export-summary-line">
        <span>完整 {plan.records.length} 条</span>
        <span>文件 {plan.files.length} 个</span>
        {skippedRecords > 0 && <span className="export-summary-warn">待完善 {skippedRecords} 条</span>}
        <code>{zipName}</code>
      </div>

      {skippedRecords > 0 && (
        <div className="export-notice export-notice--warning">
          <strong>以下未完成的归档不会导出：</strong>
          <ul className="export-skipped-list">
            {plan.skipped.map((item) => (
              <li key={item.recordId}>
                <span className="export-skipped-title">{item.title}</span>
                <span className="export-skipped-issues">{item.issues.join('；')}</span>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => onEditRecord(item.recordId)}
                >
                  去完善
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {plan.renamedCount > 0 && (
        <p className="export-notice export-notice--info">
          有 {plan.renamedCount} 个文件重名，已自动追加 (2) 等序号。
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
                      <code>{file.fileName}</code>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      ) : (
        <div className="export-empty">还没有可以导出的完整归档。</div>
      )}

      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}

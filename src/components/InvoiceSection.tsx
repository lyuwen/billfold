import { useId } from 'react';
import type { Attachment } from '../types';
import { FileThumbnail } from './FileThumbnail';
import { formatBytes, isImageAttachment } from '../lib/files';

interface InvoiceSectionProps {
  invoice: Attachment | null;
  onCamera: () => void;
  onImport: () => void;
  onPreview: (attachment: Attachment) => void;
  onRemove: (attachment: Attachment) => void;
}

export function InvoiceSection({
  invoice,
  onCamera,
  onImport,
  onPreview,
  onRemove,
}: InvoiceSectionProps) {
  const headingId = `${useId().replace(/:/g, '')}-invoice`;
  const typeLabel = invoice
    ? `${isImageAttachment(invoice) ? '图片' : 'PDF'} · ${formatBytes(invoice.size)}`
    : '';

  return (
    <section className="editor-section" aria-labelledby={headingId}>
      <div className="section-head">
        <h2 id={headingId}>发票</h2>
        <span className="section-hint">仅 1 张</span>
      </div>

      {!invoice ? (
        <div className="invoice-row invoice-row--empty">
          <span className="invoice-empty-text">未添加发票</span>
          <div className="inline-actions">
            <button type="button" className="btn btn-sm btn-secondary" onClick={onCamera}>
              拍照
            </button>
            <button type="button" className="btn btn-sm btn-secondary" onClick={onImport}>
              导入
            </button>
          </div>
        </div>
      ) : (
        <div className="invoice-row">
          <button
            type="button"
            className="invoice-thumb"
            onClick={() => onPreview(invoice)}
            aria-label="查看发票"
            title="查看发票"
          >
            <FileThumbnail attachment={invoice} fit="contain" />
          </button>
          <div className="invoice-info">
            <span className="invoice-info-main">发票已添加</span>
            <span className="invoice-info-sub">
              {typeLabel}
              {invoice.scanned ? ' · 已扫描' : ''}
            </span>
          </div>
          <div className="inline-actions">
            <button type="button" className="btn btn-sm btn-secondary" onClick={onCamera}>
              重拍
            </button>
            <button type="button" className="btn btn-sm btn-secondary" onClick={onImport}>
              更换
            </button>
            <button
              type="button"
              className="btn btn-sm btn-danger-text"
              onClick={() => onRemove(invoice)}
            >
              移除
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

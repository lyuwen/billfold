import { useId } from 'react';
import { Camera, FileUp, Receipt, RefreshCw, Trash2 } from 'lucide-react';
import type { Attachment } from '../types';
import { FileThumbnail } from './FileThumbnail';
import { formatBytes, isImageAttachment } from '../lib/files';
import { fileExtension } from '../lib/naming';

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
  const titleId = `${useId().replace(/:/g, '')}-invoice-title`;

  return (
    <section className="panel editor-panel" aria-labelledby={titleId}>
      <header className="panel-head">
        <div>
          <p className="panel-kicker">02 · 发票</p>
          <h2 id={titleId}>拍下这张发票</h2>
        </div>
        <span className="panel-count">每条归档仅保留 1 张</span>
      </header>

      {!invoice ? (
        <div className="invoice-empty">
          <div className="invoice-empty-mark" aria-hidden="true">
            <Receipt size={36} />
            <span className="invoice-empty-stamp">发票</span>
          </div>
          <div className="invoice-empty-copy">
            <h3>拍摄发票，或导入已有文件</h3>
            <p>
              一张发票对应一条归档。拍完后可以裁剪边角、增强清晰度，像用扫描仪一样把它收进来。
            </p>
            <div className="invoice-empty-actions">
              <button type="button" className="btn btn-primary" onClick={onCamera}>
                <Camera size={17} aria-hidden="true" />
                拍照扫描发票
              </button>
              <button type="button" className="btn btn-secondary" onClick={onImport}>
                <FileUp size={17} aria-hidden="true" />
                导入图片 / PDF
              </button>
            </div>
            <p className="mini-note">支持 JPG、PNG、PDF 等常见格式。手机端会直接调用相机。</p>
          </div>
        </div>
      ) : (
        <div className="invoice-filled">
          <button
            type="button"
            className="invoice-preview"
            onClick={() => onPreview(invoice)}
            aria-label="查看发票"
          >
            <FileThumbnail attachment={invoice} fit="contain" />
            <span className="invoice-preview-badge">
              {invoice.kind === 'invoice' ? '发票' : '文件'} · 1
            </span>
            <span className="invoice-preview-hint">点按查看</span>
          </button>
          <div className="invoice-meta">
            <div className="invoice-meta-head">
              <span className="file-kind-chip">
                {isImageAttachment(invoice)
                  ? `图片 · ${fileExtension(invoice.fileName, invoice.mimeType).toUpperCase()}`
                  : 'PDF 文档'}
              </span>
              {invoice.scanned && <span className="scan-chip">扫描增强</span>}
            </div>
            <p className="invoice-file-name" title={invoice.fileName}>
              {invoice.fileName}
            </p>
            <p className="invoice-file-size">{formatBytes(invoice.size)}</p>
            <div className="invoice-actions">
              <button type="button" className="btn btn-secondary btn-small" onClick={onCamera}>
                <RefreshCw size={15} aria-hidden="true" />
                重拍
              </button>
              <button type="button" className="btn btn-secondary btn-small" onClick={onImport}>
                <FileUp size={15} aria-hidden="true" />
                更换文件
              </button>
              <button
                type="button"
                className="btn btn-quiet-danger btn-small"
                onClick={() => onRemove(invoice)}
              >
                <Trash2 size={15} aria-hidden="true" />
                移除
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

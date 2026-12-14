import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  FileText,
  Trash2,
} from 'lucide-react';
import type { Attachment, AttachmentKind } from '../types';
import { Modal } from './Modal';
import { useObjectUrl } from '../hooks/useObjectUrl';
import { isImageAttachment, isPdfAttachment, formatBytes } from '../lib/files';
import { fileExtension } from '../lib/naming';

interface AttachmentDialogProps {
  attachment: Attachment;
  kind: AttachmentKind;
  label: string;
  position: number;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMove: (direction: -1 | 1) => void;
  onDelete: () => void;
  onClose: () => void;
}

export function AttachmentDialog({
  attachment,
  kind,
  label,
  position,
  canMoveUp,
  canMoveDown,
  onMove,
  onDelete,
  onClose,
}: AttachmentDialogProps) {
  const url = useObjectUrl(attachment.blob);
  const [imageFailed, setImageFailed] = useState(false);
  const image = isImageAttachment(attachment);
  const pdf = isPdfAttachment(attachment);
  const title = kind === 'invoice' ? '发票' : `${label} · 第 ${position} 份`;
  const typeLabel = image
    ? `图片 · ${fileExtension(attachment.fileName, attachment.mimeType).toUpperCase()}`
    : pdf
      ? 'PDF 文档'
      : attachment.mimeType || '文件';

  return (
    <Modal
      onClose={onClose}
      title={title}
      size="wide"
      footer={
        <div className="attachment-actions">
          <button type="button" className="btn btn-quiet-danger" onClick={onDelete}>
            <Trash2 size={16} aria-hidden="true" />
            删除
          </button>
          <div className="attachment-actions-main">
            {kind === 'material' && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={!canMoveUp}
                  onClick={() => onMove(-1)}
                >
                  <ArrowUp size={16} aria-hidden="true" />
                  前移
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={!canMoveDown}
                  onClick={() => onMove(1)}
                >
                  <ArrowDown size={16} aria-hidden="true" />
                  后移
                </button>
              </>
            )}
            <button type="button" className="btn btn-primary" onClick={onClose}>
              完成
            </button>
          </div>
        </div>
      }
    >
      <div className="attachment-preview">
        {image && url && !imageFailed ? (
          <img src={url} alt={`${label}预览`} onError={() => setImageFailed(true)} />
        ) : pdf && url ? (
          <div className="attachment-pdf-preview">
            <iframe src={url} title={`${label} PDF 预览`} />
            <div className="attachment-pdf-fallback">
              <FileText size={17} aria-hidden="true" />
              <span>如果预览没有显示，可以</span>
              <a href={url} target="_blank" rel="noreferrer">
                在新窗口打开 PDF
                <ExternalLink size={14} aria-hidden="true" />
              </a>
            </div>
          </div>
        ) : (
          <div className="attachment-file-fallback">
            <FileText size={44} aria-hidden="true" />
            <span>{image ? '当前浏览器无法预览这张图片，但原文件仍会保留。' : '这个文件没有可用的内嵌预览。'}</span>
          </div>
        )}
      </div>
      <dl className="attachment-meta">
        <div>
          <dt>当前文件</dt>
          <dd title={attachment.fileName}>{attachment.fileName}</dd>
        </div>
        <div>
          <dt>文件类型</dt>
          <dd>{typeLabel}</dd>
        </div>
        <div>
          <dt>文件大小</dt>
          <dd>{formatBytes(attachment.size)}</dd>
        </div>
        <div>
          <dt>处理方式</dt>
          <dd>{attachment.scanned ? '已扫描处理' : '保留原文件'}</dd>
        </div>
      </dl>
      <p className="mini-note attachment-note">
        {kind === 'invoice'
          ? '每条归档只保留一张发票。移除后可以重新拍照或导入新的发票。'
          : `当前是「${label}」的第 ${position} 份。前移 / 后移会同步改变导出的编号。`}
      </p>
    </Modal>
  );
}

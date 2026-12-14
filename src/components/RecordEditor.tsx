import { useMemo, useRef, useState } from 'react';
import type { ArchiveRecord, ArchiveTemplate, Attachment, NewAttachmentInput } from '../types';
import { INVOICE_LABEL } from '../constants';
import {
  getInvoice,
  groupMaterials,
  isRecordEmpty,
  isRecordReady,
  listRecordFiles,
  namingTemplateUsesToken,
  recordDisplayTitle,
} from '../lib/naming';
import { isImageFile, isPdfFile, pickFiles } from '../lib/files';
import { createId } from '../lib/id';
import { BaseInfoSection } from './BaseInfoSection';
import { InvoiceSection } from './InvoiceSection';
import { MaterialsSection } from './MaterialsSection';
import { ScanDialog } from './ScanDialog';
import { AttachmentDialog } from './AttachmentDialog';
import { ConfirmDialog } from './ConfirmDialog';

interface RecordEditorProps {
  record: ArchiveRecord;
  template: ArchiveTemplate;
  onUpdate: (updater: (record: ArchiveRecord) => ArchiveRecord) => void;
  onBack: () => void;
  onDelete: () => void;
  onNewRecord: () => void;
  suggestions: {
    campuses: string[];
    companies: string[];
    products: string[];
  };
  notify: (message: string, tone?: 'success' | 'warning' | 'error') => void;
}

type PendingDelete =
  | { type: 'record' }
  | { type: 'attachment'; attachment: Attachment; label: string; position: number };

function makeAttachment(
  kind: 'invoice' | 'material',
  label: string,
  input: NewAttachmentInput,
): Attachment {
  return {
    id: createId('att'),
    kind,
    label,
    fileName: input.fileName,
    mimeType: input.mimeType,
    size: input.blob.size,
    blob: input.blob,
    scanned: input.scanned,
    width: input.width,
    height: input.height,
    addedAt: Date.now(),
  };
}

export function RecordEditor({
  record,
  template,
  onUpdate,
  onBack,
  onDelete,
  onNewRecord,
  suggestions,
  notify,
}: RecordEditorProps) {
  const [scanQueue, setScanQueue] = useState<{
    files: File[];
    kind: 'invoice' | 'material';
    label: string;
  } | null>(null);
  const [previewAttachmentId, setPreviewAttachmentId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const scanSavedRef = useRef(0);

  const invoice = getInvoice(record.attachments);
  const materialGroups = useMemo(
    () => groupMaterials(record.attachments, template.materials),
    [record.attachments, template.materials],
  );
  const ready = isRecordReady(record, template);
  const namedFiles = listRecordFiles(record, template);
  const selectedInvoiceType = record.invoiceType
    ? template.invoiceTypes.find((type) => type.name === record.invoiceType)
    : undefined;
  const defaultLabels = selectedInvoiceType?.defaultMaterials ?? [];
  const hasBase = Boolean(
    record.campus.trim() &&
      record.platform &&
      record.company.trim() &&
      record.product.trim() &&
      (!namingTemplateUsesToken(template.namingTemplate, '发票类型') ||
        record.invoiceType.trim()),
  );
  const previewEntry = previewAttachmentId
    ? namedFiles.find((entry) => entry.attachment.id === previewAttachmentId) ?? null
    : null;
  const previewGroup = previewEntry
    ? namedFiles.filter(
        (entry) =>
          entry.attachment.kind === previewEntry.attachment.kind &&
          entry.label === previewEntry.label,
      )
    : [];
  const previewPosition = previewEntry
    ? previewGroup.findIndex((entry) => entry.attachment.id === previewEntry.attachment.id) + 1
    : 0;
  const title =
    recordDisplayTitle(record) === '未完成归档' ? '新建归档' : recordDisplayTitle(record);

  const appendAttachments = (
    kind: 'invoice' | 'material',
    attachments: Attachment[],
  ) => {
    if (attachments.length === 0) return;
    onUpdate((current) => {
      if (kind === 'invoice') {
        return {
          ...current,
          attachments: [
            attachments[0],
            ...current.attachments.filter((item) => item.kind !== 'invoice'),
          ],
        };
      }
      return { ...current, attachments: [...current.attachments, ...attachments] };
    });
  };

  const addDirectFiles = (kind: 'invoice' | 'material', label: string, files: File[]) => {
    if (files.length === 0) return;
    const attachments = files.map((file) =>
      makeAttachment(kind, label, {
        fileName: file.name || '文件',
        mimeType: file.type || (isPdfFile(file) ? 'application/pdf' : 'application/octet-stream'),
        blob: file,
        scanned: false,
      }),
    );
    appendAttachments(kind, attachments);
  };

  const handleIncomingFiles = (
    kind: 'invoice' | 'material',
    label: string,
    pickedFiles: File[],
  ) => {
    const supported = pickedFiles.filter((file) => isImageFile(file) || isPdfFile(file));
    const ignored = pickedFiles.length - supported.length;
    if (ignored > 0) {
      notify(`已忽略 ${ignored} 个不支持的文件，仅支持图片和 PDF`, 'warning');
    }
    if (supported.length === 0) return;

    if (kind === 'invoice') {
      const first = supported[0];
      if (supported.length > 1) {
        notify('每条归档只保留一张发票，已使用第一张', 'warning');
      }
      if (isImageFile(first)) {
        scanSavedRef.current = 0;
        setScanQueue({ files: [first], kind, label });
      } else {
        addDirectFiles(kind, label, [first]);
      }
      return;
    }

    const images = supported.filter((file) => isImageFile(file));
    const documents = supported.filter((file) => !isImageFile(file));
    if (documents.length > 0) addDirectFiles(kind, label, documents);
    if (images.length > 0) {
      scanSavedRef.current = 0;
      setScanQueue({ files: images, kind, label });
    }
  };

  const pickAndHandle = async (
    kind: 'invoice' | 'material',
    label: string,
    mode: 'camera' | 'import',
  ) => {
    try {
      const files = await pickFiles({
        accept: mode === 'camera' ? 'image/*' : 'image/*,application/pdf,.pdf',
        capture: mode === 'camera' ? 'environment' : undefined,
        multiple: mode === 'import' && kind === 'material',
      });
      if (files.length > 0) handleIncomingFiles(kind, label, files);
    } catch {
      notify('打开文件选择器失败，请重试', 'error');
    }
  };

  const handleScanAccept = (input: NewAttachmentInput) => {
    if (!scanQueue) return;
    scanSavedRef.current += 1;
    const attachment = makeAttachment(scanQueue.kind, scanQueue.label, input);
    appendAttachments(scanQueue.kind, [attachment]);
  };

  const closeScanDialog = () => {
    scanSavedRef.current = 0;
    setScanQueue(null);
  };

  const moveAttachment = (attachmentId: string, direction: -1 | 1) => {
    onUpdate((current) => {
      const entry = listRecordFiles(current, template).find(
        (item) => item.attachment.id === attachmentId,
      );
      if (!entry) return current;
      const group = current.attachments.filter(
        (item) => item.kind === entry.attachment.kind && item.label === entry.label,
      );
      const position = group.findIndex((item) => item.id === attachmentId);
      const targetPosition = position + direction;
      if (position < 0 || targetPosition < 0 || targetPosition >= group.length) {
        return current;
      }
      const reordered = [...group];
      [reordered[position], reordered[targetPosition]] = [
        reordered[targetPosition],
        reordered[position],
      ];
      const groupIds = new Set(group.map((item) => item.id));
      let groupIndex = 0;
      const attachments = current.attachments.map((item) =>
        groupIds.has(item.id) ? reordered[groupIndex++] : item,
      );
      return { ...current, attachments };
    });
  };

  const requestDeleteAttachment = (attachment: Attachment, position: number) => {
    setPreviewAttachmentId(null);
    setPendingDelete({ type: 'attachment', attachment, label: attachment.label, position });
  };

  const confirmPendingDelete = () => {
    const target = pendingDelete;
    setPendingDelete(null);
    if (!target) return;
    if (target.type === 'record') {
      onDelete();
      return;
    }
    onUpdate((current) => ({
      ...current,
      attachments: current.attachments.filter((item) => item.id !== target.attachment.id),
    }));
  };

  return (
    <div className="page page--editor">
      <div className="editor-nav">
        <button type="button" className="link-button" onClick={onBack}>
          ← 返回列表
        </button>
        <span className={`status ${ready ? 'status--ready' : 'status--draft'}`}>
          {ready ? '可导出' : '待完善'}
        </span>
      </div>

      <div className="editor-title-row">
        <h1>{title}</h1>
        <span className="editor-file-count">{record.attachments.length} 个文件</span>
      </div>

      <BaseInfoSection
        record={record}
        template={template}
        onUpdate={onUpdate}
        suggestions={suggestions}
      />
      <InvoiceSection
        invoice={invoice}
        onCamera={() => void pickAndHandle('invoice', INVOICE_LABEL, 'camera')}
        onImport={() => void pickAndHandle('invoice', INVOICE_LABEL, 'import')}
        onPreview={(attachment) => setPreviewAttachmentId(attachment.id)}
        onRemove={(attachment) => requestDeleteAttachment(attachment, 1)}
      />
      <MaterialsSection
        groups={materialGroups}
        defaultLabels={defaultLabels}
        catalog={template.materials}
        invoiceType={record.invoiceType}
        invoiceTypeKnown={Boolean(selectedInvoiceType)}
        onAdd={(label, mode) => void pickAndHandle('material', label, mode)}
        onPreview={(attachment) => setPreviewAttachmentId(attachment.id)}
      />

      {hasBase && namedFiles.length > 0 && (
        <details className="filename-preview">
          <summary>文件名预览（{namedFiles.length}）</summary>
          <ul>
            {namedFiles.map((entry) => (
              <li key={entry.attachment.id}>
                <code>{entry.fileName}</code>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="editor-footer">
        <div className="editor-footer-left">
          {!isRecordEmpty(record) && (
            <button
              type="button"
              className="btn btn-sm btn-danger-text"
              onClick={() => setPendingDelete({ type: 'record' })}
            >
              删除归档
            </button>
          )}
        </div>
        <div className="editor-footer-right">
          {ready && (
            <button type="button" className="btn btn-secondary" onClick={onNewRecord}>
              再录一条
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={onBack}>
            {ready ? '完成' : '保存并返回'}
          </button>
        </div>
      </div>

      {scanQueue && (
        <ScanDialog
          files={scanQueue.files}
          label={scanQueue.label}
          onAccept={handleScanAccept}
          onClose={closeScanDialog}
        />
      )}

      {previewEntry && (
        <AttachmentDialog
          attachment={previewEntry.attachment}
          kind={previewEntry.attachment.kind}
          label={previewEntry.label}
          position={previewPosition}
          canMoveUp={previewPosition > 1}
          canMoveDown={previewPosition < previewGroup.length}
          onMove={(direction) => moveAttachment(previewEntry.attachment.id, direction)}
          onDelete={() => requestDeleteAttachment(previewEntry.attachment, previewPosition)}
          onClose={() => setPreviewAttachmentId(null)}
        />
      )}

      {pendingDelete && (
        <ConfirmDialog
          title={
            pendingDelete.type === 'record'
              ? '删除归档？'
              : pendingDelete.attachment.kind === 'invoice'
                ? '移除发票？'
                : '删除这份材料？'
          }
          description={
            pendingDelete.type === 'record'
              ? `这条归档${record.attachments.length > 0 ? `及其 ${record.attachments.length} 个文件` : ''}会从本机删除，无法恢复。`
              : pendingDelete.attachment.kind === 'invoice'
                ? '移除后需要重新添加发票才能导出。'
                : `将删除“${pendingDelete.label}”第 ${pendingDelete.position} 份，同类材料会重新编号。`
          }
          confirmLabel={
            pendingDelete.type === 'record'
              ? '删除'
              : pendingDelete.attachment.kind === 'invoice'
                ? '移除'
                : '删除'
          }
          onConfirm={confirmPendingDelete}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </div>
  );
}

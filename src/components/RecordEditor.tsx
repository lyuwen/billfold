import { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Plus,
  Trash2,
} from 'lucide-react';
import type { ArchiveRecord, Attachment, NewAttachmentInput } from '../types';
import { INVOICE_LABEL, MATERIAL_LABELS } from '../constants';
import {
  getInvoice,
  groupMaterials,
  isRecordEmpty,
  isRecordReady,
  listRecordFiles,
  platformName,
  recordBaseNamePreview,
  recordDisplayTitle,
} from '../lib/naming';
import { isImageFile, isPdfFile, pickFiles } from '../lib/files';
import { createId } from '../lib/id';
import { BaseInfoSection } from './BaseInfoSection';
import { InvoiceSection } from './InvoiceSection';
import { MaterialsSection } from './MaterialsSection';
import { NamingCard } from './NamingCard';
import { SourceSheet } from './SourceSheet';
import { CustomMaterialDialog } from './CustomMaterialDialog';
import { ScanDialog } from './ScanDialog';
import { AttachmentDialog } from './AttachmentDialog';
import { ConfirmDialog } from './ConfirmDialog';

interface RecordEditorProps {
  record: ArchiveRecord;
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

type SourceTarget = { kind: 'invoice' | 'material'; label: string };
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
  onUpdate,
  onBack,
  onDelete,
  onNewRecord,
  suggestions,
  notify,
}: RecordEditorProps) {
  const [sourceTarget, setSourceTarget] = useState<SourceTarget | null>(null);
  const [customMaterialOpen, setCustomMaterialOpen] = useState(false);
  const [scanQueue, setScanQueue] = useState<{
    files: File[];
    kind: 'invoice' | 'material';
    label: string;
  } | null>(null);
  const [previewAttachmentId, setPreviewAttachmentId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const scanSavedRef = useRef(0);

  const invoice = getInvoice(record.attachments);
  const materialGroups = useMemo(() => groupMaterials(record.attachments), [record.attachments]);
  const availableLabels = MATERIAL_LABELS.filter(
    (label) => !materialGroups.some((group) => group.label === label),
  );
  const ready = isRecordReady(record);
  const namedFiles = listRecordFiles(record);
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
  const title = recordDisplayTitle(record) === '未完成归档' ? '新建归档' : recordDisplayTitle(record);
  const subtitleParts = [
    record.campus.trim(),
    platformName(record.platform),
    record.attachments.length > 0 ? `${record.attachments.length} 份文件` : '还没有文件',
  ].filter(Boolean);

  const appendAttachments = (
    kind: 'invoice' | 'material',
    attachments: Attachment[],
  ) => {
    if (attachments.length === 0) return;
    onUpdate((current) => {
      if (kind === 'invoice') {
        return {
          ...current,
          attachments: [attachments[0], ...current.attachments.filter((item) => item.kind !== 'invoice')],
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
    notify(
      kind === 'invoice' ? '已添加发票' : `已添加 ${attachments.length} 份${label}`,
      'success',
    );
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
    const savedCount = scanSavedRef.current;
    const target = scanQueue;
    scanSavedRef.current = 0;
    setScanQueue(null);
    if (savedCount > 0 && target) {
      notify(
        target.kind === 'invoice' ? '已添加发票' : `已添加 ${savedCount} 份${target.label}`,
        'success',
      );
    }
  };

  const handleSourceCamera = () => {
    if (!sourceTarget) return;
    const target = sourceTarget;
    setSourceTarget(null);
    void pickAndHandle(target.kind, target.label, 'camera');
  };

  const handleSourceImport = () => {
    if (!sourceTarget) return;
    const target = sourceTarget;
    setSourceTarget(null);
    void pickAndHandle(target.kind, target.label, 'import');
  };

  const handleCustomConfirm = (label: string) => {
    setCustomMaterialOpen(false);
    setSourceTarget({ kind: 'material', label });
  };

  const moveAttachment = (attachmentId: string, direction: -1 | 1) => {
    onUpdate((current) => {
      const entry = listRecordFiles(current).find(
        (item) => item.attachment.id === attachmentId,
      );
      if (!entry) return current;
      const group = current.attachments.filter(
        (item) =>
          item.kind === entry.attachment.kind && item.label === entry.label,
      );
      const position = group.findIndex((item) => item.id === attachmentId);
      const targetPosition = position + direction;
      if (
        position < 0 ||
        targetPosition < 0 ||
        targetPosition >= group.length
      ) {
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
    notify(target.attachment.kind === 'invoice' ? '已移除发票' : '已删除这份材料', 'success');
  };

  return (
    <div className="page page--editor">
      <div className="editor-topline">
        <button type="button" className="back-link" onClick={onBack}>
          <ArrowLeft size={17} aria-hidden="true" />
          返回归档
        </button>
        <span className={`editor-state ${ready ? 'editor-state--ready' : ''}`}>
          {ready ? '可导出' : '编辑中，自动保存'}
        </span>
      </div>

      <header className="editor-heading">
        <div>
          <p className="eyebrow">归档编辑</p>
          <h1>{title}</h1>
          <p className="editor-subtitle">
            {subtitleParts.length > 0
              ? subtitleParts.join(' · ')
              : '填写基础信息，拍下发票，再按需添加辅助材料。'}
          </p>
        </div>
      </header>

      <div className="editor-grid">
        <div className="editor-main">
          <BaseInfoSection record={record} onUpdate={onUpdate} suggestions={suggestions} />
          <InvoiceSection
            invoice={invoice}
            onCamera={() => void pickAndHandle('invoice', INVOICE_LABEL, 'camera')}
            onImport={() => void pickAndHandle('invoice', INVOICE_LABEL, 'import')}
            onPreview={(attachment) => setPreviewAttachmentId(attachment.id)}
            onRemove={(attachment) => requestDeleteAttachment(attachment, 1)}
          />
          <MaterialsSection
            groups={materialGroups}
            availableLabels={availableLabels}
            onAddLabel={(label) => setSourceTarget({ kind: 'material', label })}
            onAddCustom={() => setCustomMaterialOpen(true)}
            onAddMore={(label) => setSourceTarget({ kind: 'material', label })}
            onPreview={(attachment) => setPreviewAttachmentId(attachment.id)}
          />
        </div>
        <NamingCard record={record} />
      </div>

      <div className="editor-footer">
        <div className="editor-footer-left">
          {!isRecordEmpty(record) && (
            <button
              type="button"
              className="btn btn-quiet-danger"
              onClick={() => setPendingDelete({ type: 'record' })}
            >
              <Trash2 size={16} aria-hidden="true" />
              删除此归档
            </button>
          )}
        </div>
        <div className="editor-footer-right">
          {ready && (
            <button type="button" className="btn btn-secondary btn-large" onClick={onNewRecord}>
              <Plus size={18} aria-hidden="true" />
              再录一条
            </button>
          )}
          <button type="button" className="btn btn-primary btn-large" onClick={onBack}>
            <Check size={18} aria-hidden="true" />
            {ready ? '完成' : '保存并返回'}
          </button>
        </div>
      </div>

      {sourceTarget && (
        <SourceSheet
          label={sourceTarget.label}
          kind={sourceTarget.kind}
          onCamera={handleSourceCamera}
          onImport={handleSourceImport}
          onClose={() => setSourceTarget(null)}
        />
      )}

      {customMaterialOpen && (
        <CustomMaterialDialog
          existingLabels={materialGroups.map((group) => group.label)}
          previewBase={recordBaseNamePreview(record)}
          onClose={() => setCustomMaterialOpen(false)}
          onConfirm={handleCustomConfirm}
        />
      )}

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
          onDelete={() =>
            requestDeleteAttachment(previewEntry.attachment, previewPosition)
          }
          onClose={() => setPreviewAttachmentId(null)}
        />
      )}

      {pendingDelete && (
        <ConfirmDialog
          title={
            pendingDelete.type === 'record'
              ? '删除这条归档？'
              : pendingDelete.attachment.kind === 'invoice'
                ? '移除这张发票？'
                : '删除这份材料？'
          }
          description={
            pendingDelete.type === 'record'
              ? `这条归档${record.attachments.length > 0 ? `和其中的 ${record.attachments.length} 份文件` : ''}会从本机彻底删除，无法恢复。`
              : pendingDelete.attachment.kind === 'invoice'
                ? '移除发票后，这条归档需要重新添加发票才能导出。'
                : `「${pendingDelete.label}」的第 ${pendingDelete.position} 份材料会被删除，同类的其余材料会自动重新编号。`
          }
          confirmLabel={
            pendingDelete.type === 'record'
              ? '删除归档'
              : pendingDelete.attachment.kind === 'invoice'
                ? '移除发票'
                : '删除材料'
          }
          onConfirm={confirmPendingDelete}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </div>
  );
}

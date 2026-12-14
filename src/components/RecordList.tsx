import { useState } from 'react';
import type { ArchiveRecord, ArchiveTemplate } from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import {
  countFiles,
  getInvoice,
  groupMaterials,
  isRecordReady,
  namingTemplateUsesToken,
  platformName,
  recordDisplayTitle,
  validateRecord,
} from '../lib/naming';

interface RecordListProps {
  records: ArchiveRecord[];
  template: ArchiveTemplate;
  onNew: () => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
}

interface RecordRowProps {
  record: ArchiveRecord;
  template: ArchiveTemplate;
  onOpen: () => void;
  onDelete: () => void;
}

function RecordRow({ record, template, onOpen, onDelete }: RecordRowProps) {
  const ready = isRecordReady(record, template);
  const invoice = getInvoice(record.attachments);
  const groups = groupMaterials(record.attachments, template.materials);
  const issues = validateRecord(record, template)
    .map((issue) => issue.message)
    .join('；');
  const facility = record.campus.trim() || '未填院区';
  const platform = platformName(record.platform) || '未选平台';
  const name =
    [record.company.trim(), record.product.trim()].filter(Boolean).join(' · ') ||
    '未命名归档';
  const invoiceType = record.invoiceType.trim();
  const typeRequired = namingTemplateUsesToken(template.namingTemplate, '发票类型');
  const summaryParts: string[] = [];
  if (invoiceType) summaryParts.push(invoiceType);
  else if (typeRequired) summaryParts.push('缺发票类型');
  summaryParts.push(invoice ? '发票1' : '缺发票');
  for (const group of groups) {
    summaryParts.push(`${group.label}${group.attachments.length}`);
  }
  const summary = summaryParts.join(' ');
  const files = countFiles(record);

  return (
    <div className="record-row" role="listitem">
      <div className="record-main">
        <div className="record-primary">
          <span className="tag">{facility}</span>
          <span className="tag">{platform}</span>
          <span className="record-name" title={name}>
            {name}
          </span>
        </div>
        <div className="record-secondary">
          <span className="record-materials" title={summary}>
            {summary}
          </span>
          <span className="record-files">{files} 份</span>
          {!ready && (
            <span className="record-warn" title={issues}>
              待完善
            </span>
          )}
        </div>
      </div>
      <div className="record-actions">
        <button
          type="button"
          className="link-button"
          onClick={onOpen}
          aria-label={`编辑 ${name}`}
        >
          编辑
        </button>
        <button
          type="button"
          className="link-button link-button--danger"
          onClick={onDelete}
          aria-label={`删除 ${name}`}
        >
          删除
        </button>
      </div>
    </div>
  );
}

export function RecordList({ records, template, onNew, onOpen, onDelete }: RecordListProps) {
  const [pendingDelete, setPendingDelete] = useState<ArchiveRecord | null>(null);

  if (records.length === 0) {
    return (
      <div className="page page--list">
        <div className="empty-box">
          <p className="empty-title">还没有归档</p>
          <button type="button" className="btn btn-primary" onClick={onNew}>
            新建第一条归档
          </button>
        </div>
      </div>
    );
  }

  const totalFiles = records.reduce((total, record) => total + countFiles(record), 0);
  const incomplete = records.filter((record) => !isRecordReady(record, template)).length;

  return (
    <div className="page page--list">
      <div className="list-head">
        <h1>归档列表</h1>
        <span className="list-count">
          共 {records.length} 条，{totalFiles} 个文件
          {incomplete > 0 ? `，${incomplete} 条待完善` : ''}
        </span>
      </div>
      <div className="record-list" role="list">
        {records.map((record) => (
          <RecordRow
            key={record.id}
            record={record}
            template={template}
            onOpen={() => onOpen(record.id)}
            onDelete={() => setPendingDelete(record)}
          />
        ))}
      </div>

      {pendingDelete && (
        <ConfirmDialog
          title="删除归档？"
          description={`“${recordDisplayTitle(pendingDelete)}”及其 ${countFiles(pendingDelete)} 个文件会从本机删除，无法恢复。`}
          confirmLabel="删除"
          onConfirm={() => {
            onDelete(pendingDelete.id);
            setPendingDelete(null);
          }}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </div>
  );
}

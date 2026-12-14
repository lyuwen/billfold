import { Circle, CircleCheck, FileText, TriangleAlert } from 'lucide-react';
import type { ArchiveRecord } from '../types';
import { getInvoice, groupMaterials, isRecordReady, listRecordFiles, recordBaseNamePreview, validateRecord, fileNameLengthWarning } from '../lib/naming';

interface NamingCardProps {
  record: ArchiveRecord;
}

export function NamingCard({ record }: NamingCardProps) {
  const entries = listRecordFiles(record);
  const ready = isRecordReady(record);
  const issues = validateRecord(record);
  const hasBase =
    Boolean(record.campus.trim()) &&
    Boolean(record.platform) &&
    Boolean(record.company.trim()) &&
    Boolean(record.product.trim());
  const invoice = getInvoice(record.attachments);
  const groups = groupMaterials(record.attachments);
  const materialCount = groups.reduce((count, group) => count + group.attachments.length, 0);
  const warning = fileNameLengthWarning(record);
  const visibleEntries = entries.slice(0, 6);
  const hiddenEntries = entries.length - visibleEntries.length;

  return (
    <aside className="editor-aside" aria-label="命名预览与检查清单">
      <section className="panel naming-card">
        <header className="panel-head panel-head--stacked">
          <div>
            <p className="panel-kicker">命名预览</p>
            <h2>这些文件会这样命名</h2>
          </div>
        </header>
        <div className="naming-formula" aria-hidden="true">
          <span className="name-token name-token--place">院区</span>
          <span className="name-token name-token--place">平台</span>
          <span className="name-token name-token--place">公司名</span>
          <span className="name-token name-token--place">商品名</span>
          <span className="name-dash">-</span>
          <span className="name-token name-token--material">材料</span>
          <span className="name-token name-token--number">编号</span>
          <span className="name-ext">.后缀</span>
        </div>

        {warning && (
          <p className="inline-warning">
            <TriangleAlert size={15} aria-hidden="true" />
            {warning}
          </p>
        )}

        {hasBase && entries.length > 0 ? (
          <div className="name-preview-list">
            {visibleEntries.map((entry) => (
              <div className="name-preview-row" key={entry.attachment.id}>
                <span className="name-preview-icon">
                  <FileText size={14} aria-hidden="true" />
                </span>
                <code>{entry.fileName}</code>
              </div>
            ))}
            {hiddenEntries > 0 && (
              <p className="name-preview-more">另有 {hiddenEntries} 个文件，导出时同样按规则命名。</p>
            )}
          </div>
        ) : (
          <div className="name-preview-placeholder">
            <code>{recordBaseNamePreview(record)}-入库单1.jpg</code>
            <span>
              {hasBase ? '添加材料后，这里会换成真实文件。' : '填好基础信息后，这里会显示真实文件名。'}
            </span>
          </div>
        )}

        <p className="mini-note naming-note">
          相同材料按录入顺序从 1 编号；发票固定为「发票1」。字段标签只作说明，真实文件名中不会出现。
        </p>
      </section>

      <section className="panel checklist-card">
        <p className="panel-kicker">导出检查</p>
        <ul className="checklist">
          <li className={hasBase ? 'is-done' : ''}>
            {hasBase ? <CircleCheck size={18} aria-hidden="true" /> : <Circle size={18} aria-hidden="true" />}
            <span>基础信息完整</span>
          </li>
          <li className={invoice ? 'is-done' : ''}>
            {invoice ? <CircleCheck size={18} aria-hidden="true" /> : <Circle size={18} aria-hidden="true" />}
            <span>{invoice ? '发票已添加' : '添加一张发票'}</span>
          </li>
          <li className={materialCount > 0 ? 'is-done' : 'is-optional'}>
            {materialCount > 0 ? (
              <CircleCheck size={18} aria-hidden="true" />
            ) : (
              <Circle size={18} aria-hidden="true" />
            )}
            <span>{materialCount > 0 ? `辅助材料 ${materialCount} 份` : '辅助材料（可选）'}</span>
          </li>
        </ul>
        {ready ? (
          <div className="ready-callout">
            <CircleCheck size={17} aria-hidden="true" />
            <span>这条归档已经可以导出。</span>
          </div>
        ) : (
          <p className="checklist-hint">
            {issues.length > 0 ? `还差 ${issues.length} 项。` : '完成后返回归档首页，即可一键导出。'}
          </p>
        )}
      </section>
    </aside>
  );
}

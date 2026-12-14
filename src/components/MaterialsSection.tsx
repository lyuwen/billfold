import { useEffect, useId, useMemo, useState } from 'react';
import type { Attachment, MaterialGroup } from '../types';
import { FileThumbnail } from './FileThumbnail';

interface MaterialsSectionProps {
  groups: MaterialGroup[];
  defaultLabels: string[];
  catalog: string[];
  invoiceType: string;
  invoiceTypeKnown: boolean;
  onAdd: (label: string, mode: 'camera' | 'import') => void;
  onPreview: (attachment: Attachment) => void;
}

interface MaterialRow {
  label: string;
  attachments: Attachment[];
}

export function MaterialsSection({
  groups,
  defaultLabels,
  catalog,
  invoiceType,
  invoiceTypeKnown,
  onAdd,
  onPreview,
}: MaterialsSectionProps) {
  const headingId = `${useId().replace(/:/g, '')}-materials`;
  const [otherChoice, setOtherChoice] = useState('');

  const defaultSet = useMemo(() => new Set(defaultLabels), [defaultLabels]);
  const groupsByLabel = useMemo(
    () => new Map(groups.map((group) => [group.label, group])),
    [groups],
  );
  const labelsWithFiles = useMemo(
    () => new Set(groups.map((group) => group.label)),
    [groups],
  );
  const otherOptions = useMemo(
    () =>
      catalog.filter((label) => !defaultSet.has(label) && !labelsWithFiles.has(label)),
    [catalog, defaultSet, labelsWithFiles],
  );
  const activeOtherChoice = otherOptions.includes(otherChoice)
    ? otherChoice
    : otherOptions[0] ?? '';

  useEffect(() => {
    if (otherChoice && !otherOptions.includes(otherChoice)) {
      setOtherChoice('');
    }
  }, [otherChoice, otherOptions]);

  const rows: MaterialRow[] = [
    ...defaultLabels.map((label) => ({
      label,
      attachments: groupsByLabel.get(label)?.attachments ?? [],
    })),
    ...groups
      .filter((group) => !defaultSet.has(group.label))
      .map((group) => ({
        label: group.label,
        attachments: group.attachments,
      })),
  ];

  let hint: string | null = null;
  if (!invoiceType) hint = '选择发票类型后显示默认辅助材料';
  else if (!invoiceTypeKnown) hint = '当前发票类型不在模板中';
  else if (defaultLabels.length === 0) hint = '当前发票类型没有默认辅助材料';

  return (
    <section className="editor-section" aria-labelledby={headingId}>
      <div className="section-head">
        <h2 id={headingId}>辅助材料</h2>
        <span className="section-hint">同类多份按顺序编号</span>
      </div>

      {hint && <p className="material-hint">{hint}</p>}

      {rows.length > 0 && (
        <div className="material-rows">
          {rows.map((row) => (
            <div
              className={`material-row ${row.attachments.length === 0 ? 'material-row--empty' : ''}`}
              key={row.label}
            >
              <div className="material-row-head">
                <span className="material-row-name" title={row.label}>
                  {row.label}
                </span>
                <span className="material-row-count">{row.attachments.length}</span>
              </div>
              <div className="material-tiles">
                {row.attachments.length === 0 ? (
                  <span className="material-empty">未添加</span>
                ) : (
                  row.attachments.map((attachment, index) => (
                    <button
                      type="button"
                      className="material-tile"
                      key={attachment.id}
                      onClick={() => onPreview(attachment)}
                      aria-label={`查看${row.label}第 ${index + 1} 份`}
                    >
                      <FileThumbnail attachment={attachment} fit="contain" />
                      <span className="material-tile-index">{index + 1}</span>
                    </button>
                  ))
                )}
              </div>
              <div className="material-row-actions">
                <button
                  type="button"
                  className="link-button"
                  onClick={() => onAdd(row.label, 'camera')}
                >
                  拍照
                </button>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => onAdd(row.label, 'import')}
                >
                  导入
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {otherOptions.length > 0 && (
        <div className="material-add-row">
          <span className="material-add-label">其他材料</span>
          <select
            className="select"
            aria-label="其他材料类型"
            value={activeOtherChoice}
            onChange={(event) => setOtherChoice(event.target.value)}
          >
            {otherOptions.map((label) => (
              <option key={label} value={label}>
                {label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={() => onAdd(activeOtherChoice, 'camera')}
            disabled={!activeOtherChoice}
          >
            拍照
          </button>
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={() => onAdd(activeOtherChoice, 'import')}
            disabled={!activeOtherChoice}
          >
            导入
          </button>
        </div>
      )}
    </section>
  );
}

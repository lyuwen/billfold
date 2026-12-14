import { useEffect, useId, useMemo, useState } from 'react';
import type { Attachment, MaterialGroup } from '../types';
import {
  INVOICE_LABEL,
  MATERIAL_LABELS,
  RECORD_FIELD_MAX_LENGTH,
} from '../constants';
import {
  hasInvalidFilenameCharacters,
  sanitizeFilenamePart,
} from '../lib/naming';
import { FileThumbnail } from './FileThumbnail';

const CUSTOM_VALUE = '__custom__';

interface MaterialsSectionProps {
  groups: MaterialGroup[];
  onAdd: (label: string, mode: 'camera' | 'import') => void;
  onPreview: (attachment: Attachment) => void;
}

export function MaterialsSection({ groups, onAdd, onPreview }: MaterialsSectionProps) {
  const headingId = `${useId().replace(/:/g, '')}-materials`;
  const [choice, setChoice] = useState('');
  const [customName, setCustomName] = useState('');
  const [pendingCustomLabel, setPendingCustomLabel] = useState('');
  const [error, setError] = useState<string | null>(null);

  const availableLabels = useMemo<string[]>(
    () => MATERIAL_LABELS.filter((label) => !groups.some((group) => group.label === label)),
    [groups],
  );
  const existingLabels = useMemo(
    () =>
      new Set(
        [...MATERIAL_LABELS, ...groups.map((group) => group.label)]
          .map((label) => sanitizeFilenamePart(label))
          .filter(Boolean),
      ),
    [groups],
  );
  const activeChoice =
    choice === CUSTOM_VALUE || availableLabels.includes(choice)
      ? choice
      : availableLabels[0] ?? CUSTOM_VALUE;
  const customMode = activeChoice === CUSTOM_VALUE;

  useEffect(() => {
    if (choice && choice !== CUSTOM_VALUE && !availableLabels.includes(choice)) {
      setChoice('');
    }
  }, [availableLabels, choice]);

  useEffect(() => {
    if (pendingCustomLabel && groups.some((group) => group.label === pendingCustomLabel)) {
      setChoice('');
      setCustomName('');
      setPendingCustomLabel('');
      setError(null);
    }
  }, [groups, pendingCustomLabel]);

  const handleAdd = (mode: 'camera' | 'import') => {
    if (activeChoice !== CUSTOM_VALUE) {
      if (!activeChoice) return;
      setError(null);
      onAdd(activeChoice, mode);
      return;
    }

    const label = customName.trim();
    if (!label) {
      setError('请填写材料名称');
      return;
    }
    if (hasInvalidFilenameCharacters(label)) {
      setError('材料名称不能包含 / \\ : * ? " < > |');
      return;
    }
    if (label === INVOICE_LABEL) {
      setError('请在发票区域添加发票');
      return;
    }
    if (existingLabels.has(sanitizeFilenamePart(label))) {
      setError('这个材料类型已经存在');
      return;
    }

    setError(null);
    setPendingCustomLabel(label);
    onAdd(label, mode);
  };

  return (
    <section className="editor-section" aria-labelledby={headingId}>
      <div className="section-head">
        <h2 id={headingId}>辅助材料</h2>
        <span className="section-hint">同类多份按顺序编号</span>
      </div>

      <div className="material-add-row">
        <span className="material-add-label">添加</span>
        <select
          className="select"
          aria-label="材料类型"
          value={activeChoice}
          onChange={(event) => {
            setChoice(event.target.value);
            setError(null);
          }}
        >
          {availableLabels.map((label) => (
            <option key={label} value={label}>
              {label}
            </option>
          ))}
          <option value={CUSTOM_VALUE}>自定义材料…</option>
        </select>
        {customMode && (
          <input
            className="input material-custom-input"
            value={customName}
            onChange={(event) => {
              setCustomName(event.target.value);
              setError(null);
            }}
            placeholder="材料名称"
            maxLength={RECORD_FIELD_MAX_LENGTH.customMaterial}
            aria-label="自定义材料名称"
            autoComplete="off"
          />
        )}
        <button
          type="button"
          className="btn btn-sm btn-secondary"
          onClick={() => handleAdd('camera')}
        >
          拍照
        </button>
        <button type="button" className="btn btn-sm btn-secondary" onClick={() => handleAdd('import')}>
          导入
        </button>
      </div>
      {error && <p className="field-note field-note--error">{error}</p>}

      {groups.length > 0 && (
        <div className="material-rows">
          {groups.map((group) => (
            <div className="material-row" key={group.label}>
              <div className="material-row-head">
                <span className="material-row-name" title={group.label}>
                  {group.label}
                </span>
                <span className="material-row-count">{group.attachments.length}</span>
              </div>
              <div className="material-tiles">
                {group.attachments.map((attachment, index) => (
                  <button
                    type="button"
                    className="material-tile"
                    key={attachment.id}
                    onClick={() => onPreview(attachment)}
                    aria-label={`查看${group.label}第 ${index + 1} 份`}
                  >
                    <FileThumbnail attachment={attachment} fit="contain" />
                    <span className="material-tile-index">{index + 1}</span>
                  </button>
                ))}
              </div>
              <div className="material-row-actions">
                <button
                  type="button"
                  className="link-button"
                  onClick={() => onAdd(group.label, 'camera')}
                >
                  拍照
                </button>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => onAdd(group.label, 'import')}
                >
                  导入
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

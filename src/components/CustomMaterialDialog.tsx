import { useMemo, useState } from 'react';
import { Modal } from './Modal';
import { MATERIAL_LABELS, RECORD_FIELD_MAX_LENGTH } from '../constants';
import { hasInvalidFilenameCharacters, sanitizeFilenamePart } from '../lib/naming';

interface CustomMaterialDialogProps {
  existingLabels: string[];
  previewBase: string;
  onClose: () => void;
  onConfirm: (label: string) => void;
}

export function CustomMaterialDialog({
  existingLabels,
  previewBase,
  onClose,
  onConfirm,
}: CustomMaterialDialogProps) {
  const [value, setValue] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const label = value.trim();
  const existing = useMemo(() => {
    return new Set(
      [...MATERIAL_LABELS, ...existingLabels].map((item) => sanitizeFilenamePart(item)).filter(Boolean),
    );
  }, [existingLabels]);

  let error: string | null = null;
  if (label) {
    if (hasInvalidFilenameCharacters(label)) {
      error = '材料名称不能包含 / \\ : * ? " < > | 这些字符。';
    } else if (label === '发票') {
      error = '发票是单独的发票类别，请为辅助材料换一个名称。';
    } else if (existing.has(sanitizeFilenamePart(label))) {
      error = '这个材料类型已经存在，可以直接在列表中继续添加。';
    }
  }
  const canSubmit = Boolean(label) && !error;
  const showEmptyError = submitted && !label;

  const submit = () => {
    setSubmitted(true);
    if (!canSubmit) return;
    onConfirm(label);
  };

  return (
    <Modal
      onClose={onClose}
      title="自定义材料"
      description="给这类材料起个名字，它会出现在文件名里。"
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            取消
          </button>
          <button type="button" className="btn btn-primary" onClick={submit} disabled={!canSubmit && !showEmptyError}>
            下一步：添加文件
          </button>
        </>
      }
    >
      <div className="custom-material-form">
        <label className="field-label" htmlFor="custom-material-name">
          材料名称
        </label>
        <input
          id="custom-material-name"
          className="text-input"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              submit();
            }
          }}
          placeholder="例如：消毒记录"
          maxLength={RECORD_FIELD_MAX_LENGTH.customMaterial}
          autoComplete="off"
          data-autofocus
        />
        {showEmptyError && <p className="field-note field-note--error">请填写材料名称。</p>}
        {error && <p className="field-note field-note--error">{error}</p>}
        {!error && !showEmptyError && (
          <p className="field-note">
            最多 {RECORD_FIELD_MAX_LENGTH.customMaterial} 个字。添加后会和内置材料一样自动编号。
          </p>
        )}
        <div className="custom-material-preview">
          <span>文件名预览</span>
          <code>{previewBase}-{label || '材料'}1.jpg</code>
        </div>
      </div>
    </Modal>
  );
}

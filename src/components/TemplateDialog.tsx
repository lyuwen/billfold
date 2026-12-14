import { useId, useMemo, useRef, useState } from 'react';
import { NAMING_TOKENS, TEMPLATE_LIMITS } from '../constants';
import type { ArchiveTemplate } from '../types';
import {
  DEFAULT_TEMPLATE,
  cloneTemplate,
  normalizeArchiveTemplate,
  serializeTemplate,
  templateFileStem,
  validateMaterialLabel,
} from '../lib/template';
import {
  parseNamingTemplate,
  renderNamingFileName,
} from '../lib/naming';
import { downloadBlob, pickFiles } from '../lib/files';
import { Modal } from './Modal';

interface TemplateDialogProps {
  template: ArchiveTemplate;
  onApply: (template: ArchiveTemplate) => void;
  onClose: () => void;
}

export function TemplateDialog({
  template,
  onApply,
  onClose,
}: TemplateDialogProps) {
  const idPrefix = useId().replace(/:/g, '');
  const [draft, setDraft] = useState<ArchiveTemplate>(() => cloneTemplate(template));
  const [materialInput, setMaterialInput] = useState('');
  const [materialError, setMaterialError] = useState<string | null>(null);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const namingInputRef = useRef<HTMLInputElement>(null);
  const alertsRef = useRef<HTMLDivElement>(null);

  const validation = useMemo(() => normalizeArchiveTemplate(draft), [draft]);
  const parsedNaming = useMemo(
    () => parseNamingTemplate(draft.namingTemplate),
    [draft.namingTemplate],
  );

  const updateDraft = (updater: (current: ArchiveTemplate) => ArchiveTemplate) => {
    setDraft(updater);
    setStatus(null);
    setImportErrors([]);
  };

  const revealAlerts = () => {
    window.requestAnimationFrame(() => {
      alertsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  };

  const updateType = (
    index: number,
    updater: (
      type: ArchiveTemplate['invoiceTypes'][number],
    ) => ArchiveTemplate['invoiceTypes'][number],
  ) => {
    updateDraft((current) => ({
      ...current,
      invoiceTypes: current.invoiceTypes.map((type, typeIndex) =>
        typeIndex === index ? updater(type) : type,
      ),
    }));
  };

  const handleInsertToken = (token: string) => {
    const input = namingInputRef.current;
    const tokenText = `{${token}}`;
    if (!input) {
      updateDraft((current) => ({
        ...current,
        namingTemplate: `${current.namingTemplate}${tokenText}`,
      }));
      return;
    }
    const start = input.selectionStart ?? draft.namingTemplate.length;
    const end = input.selectionEnd ?? start;
    const next = `${draft.namingTemplate.slice(0, start)}${tokenText}${draft.namingTemplate.slice(end)}`;
    updateDraft((current) => ({ ...current, namingTemplate: next }));
    const caret = start + tokenText.length;
    window.requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(caret, caret);
    });
  };

  const handleMaterialAdd = () => {
    const label = materialInput.trim();
    const labelError = validateMaterialLabel(label);
    if (labelError) {
      setMaterialError(labelError);
      return;
    }
    if (draft.materials.includes(label)) {
      setMaterialError('这个材料类型已经在模板中');
      return;
    }
    setMaterialError(null);
    setMaterialInput('');
    updateDraft((current) => ({
      ...current,
      materials: [...current.materials, label],
    }));
  };

  const handleMaterialRemove = (label: string) => {
    setMaterialError(null);
    updateDraft((current) => ({
      ...current,
      materials: current.materials.filter((material) => material !== label),
      invoiceTypes: current.invoiceTypes.map((type) => ({
        ...type,
        defaultMaterials: type.defaultMaterials.filter((material) => material !== label),
      })),
    }));
  };

  const handleTypeAdd = () => {
    updateDraft((current) => {
      const names = new Set(current.invoiceTypes.map((type) => type.name.trim()));
      let name = '新发票类型';
      let counter = 2;
      while (names.has(name)) {
        name = `新发票类型 ${counter}`;
        counter += 1;
      }
      return {
        ...current,
        invoiceTypes: [...current.invoiceTypes, { name, defaultMaterials: [] }],
      };
    });
  };

  const handleTypeRemove = (index: number) => {
    if (draft.invoiceTypes.length <= 1) return;
    updateDraft((current) => ({
      ...current,
      invoiceTypes: current.invoiceTypes.filter((_, typeIndex) => typeIndex !== index),
    }));
  };

  const handleDefaultAdd = (index: number, label: string) => {
    if (!label) return;
    updateType(index, (type) =>
      type.defaultMaterials.includes(label)
        ? type
        : { ...type, defaultMaterials: [...type.defaultMaterials, label] },
    );
  };

  const handleDefaultRemove = (index: number, label: string) => {
    updateType(index, (type) => ({
      ...type,
      defaultMaterials: type.defaultMaterials.filter((material) => material !== label),
    }));
  };

  const handleImport = async () => {
    setImportErrors([]);
    setStatus(null);
    let files: File[];
    try {
      files = await pickFiles({
        accept: 'application/json,.json',
        multiple: false,
      });
    } catch {
      setImportErrors(['无法打开文件选择器，请重试']);
      return;
    }
    if (files.length === 0) return;

    let parsed: unknown;
    try {
      const text = await files[0].text();
      parsed = JSON.parse(text);
    } catch {
      setImportErrors(['无法读取 JSON 文件，请检查文件内容和格式']);
      revealAlerts();
      return;
    }

    const result = normalizeArchiveTemplate(parsed);
    if (!result.template) {
      setImportErrors(result.errors);
      revealAlerts();
      return;
    }

    setDraft(cloneTemplate(result.template));
    setMaterialInput('');
    setMaterialError(null);
    setStatus('已载入模板，点击“保存并应用”后生效');
  };

  const handleExport = () => {
    const result = normalizeArchiveTemplate(draft);
    if (!result.template) {
      setStatus(null);
      revealAlerts();
      return;
    }
    const blob = new Blob([serializeTemplate(result.template)], {
      type: 'application/json;charset=utf-8',
    });
    downloadBlob(blob, `${templateFileStem(result.template.name)}.json`);
    setImportErrors([]);
    setStatus('已导出当前模板 JSON');
  };

  const handleRestoreDefault = () => {
    setDraft(cloneTemplate(DEFAULT_TEMPLATE));
    setMaterialInput('');
    setMaterialError(null);
    setImportErrors([]);
    setStatus('已恢复默认模板，尚未保存');
  };

  const handleSave = () => {
    const result = normalizeArchiveTemplate(draft);
    if (!result.template) {
      setStatus(null);
      revealAlerts();
      return;
    }
    onApply(cloneTemplate(result.template));
  };

  const sampleInvoiceType = draft.invoiceTypes[0]?.name.trim() || '设备采购';
  const sampleMaterial =
    draft.invoiceTypes[0]?.defaultMaterials[0] || draft.materials[0] || '入库单';
  const previewName =
    parsedNaming.errors.length === 0
      ? renderNamingFileName(
          draft.namingTemplate,
          {
            campus: '东院区',
            platform: 'non-provincial',
            company: '康明医疗',
            product: '彩超',
            invoiceType: sampleInvoiceType,
          },
          sampleMaterial,
          1,
          'jpg',
        )
      : null;

  return (
    <Modal
      onClose={onClose}
      title="模板设置"
      description="设置文件名模板、材料类型和各发票类型的默认辅助材料。导入、编辑后，需点击“保存并应用”才会生效。"
      size="wide"
      closeOnBackdrop={false}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            取消
          </button>
          <button type="button" className="btn btn-primary" onClick={handleSave}>
            保存并应用
          </button>
        </>
      }
    >
      <div className="template-editor">
        <div className="template-toolbar">
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => void handleImport()}>
            导入 JSON
          </button>
          <button type="button" className="btn btn-sm btn-secondary" onClick={handleExport}>
            导出 JSON
          </button>
          <button
            type="button"
            className="link-button link-button--danger"
            onClick={handleRestoreDefault}
          >
            恢复默认
          </button>
        </div>

        <p className="template-note">
          “导出 JSON”可下载当前表单作为模板示例，也可留作以后上传；只有“保存并应用”会改变当前会话使用的模板。
        </p>

        <div className="template-alerts" ref={alertsRef}>
          {importErrors.length > 0 && (
            <div className="template-alert" role="alert">
              <strong>导入失败：</strong>
              <ul>
                {importErrors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            </div>
          )}
          {validation.errors.length > 0 && (
            <div className="template-alert" role="alert">
              <strong>模板需要修正：</strong>
              <ul>
                {validation.errors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {status && <p className="template-status">{status}</p>}

        <section className="template-section">
          <div className="template-section-head">
            <h3>命名模板</h3>
          </div>

          <div className="template-field">
            <label className="field-label" htmlFor={`${idPrefix}-template-name`}>
              模板名称
            </label>
            <input
              id={`${idPrefix}-template-name`}
              className="input"
              value={draft.name}
              onChange={(event) =>
                updateDraft((current) => ({ ...current, name: event.target.value }))
              }
              placeholder="例如：设备采购归档"
              maxLength={TEMPLATE_LIMITS.name}
              autoComplete="off"
            />
          </div>

          <div className="template-field">
            <label className="field-label" htmlFor={`${idPrefix}-naming-template`}>
              文件名模板
            </label>
            <input
              id={`${idPrefix}-naming-template`}
              ref={namingInputRef}
              className="input template-input"
              value={draft.namingTemplate}
              onChange={(event) =>
                updateDraft((current) => ({
                  ...current,
                  namingTemplate: event.target.value,
                }))
              }
              maxLength={TEMPLATE_LIMITS.namingTemplate}
              autoComplete="off"
              spellCheck={false}
            />
            <div className="template-tokens">
              <span className="template-token-label">可用字段</span>
              {NAMING_TOKENS.map((token) => (
                <button
                  key={token}
                  type="button"
                  className="template-token-button"
                  onClick={() => handleInsertToken(token)}
                  aria-label={`插入 {${token}}`}
                >
                  {`{${token}}`}
                </button>
              ))}
            </div>
            {previewName && (
              <p className="template-preview">
                预览：<code>{previewName}</code>
              </p>
            )}
            <p className="template-help">
              扩展名默认保留；如果模板中没写 &#123;扩展名&#125;，系统会自动补在最后。
            </p>
          </div>
        </section>

        <section className="template-section">
          <div className="template-section-head">
            <h3>材料类型</h3>
            <span className="template-section-hint">可作为默认材料，也可在“其他材料”中选择</span>
          </div>

          <div className="template-chip-list">
            {draft.materials.map((label) => (
              <span className="template-chip" key={label}>
                {label}
                <button
                  type="button"
                  onClick={() => handleMaterialRemove(label)}
                  aria-label={`移除材料类型 ${label}`}
                >
                  ×
                </button>
              </span>
            ))}
          </div>

          <div className="template-add-row">
            <input
              className="input"
              value={materialInput}
              onChange={(event) => {
                setMaterialInput(event.target.value);
                setMaterialError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  handleMaterialAdd();
                }
              }}
              placeholder="新增材料类型"
              maxLength={TEMPLATE_LIMITS.materialName}
              aria-label="新增材料类型名称"
              autoComplete="off"
            />
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={handleMaterialAdd}
            >
              添加
            </button>
          </div>
          {materialError && <p className="field-note field-note--error">{materialError}</p>}
        </section>

        <section className="template-section">
          <div className="template-section-head">
            <h3>发票类型和默认材料</h3>
            <span className="template-section-hint">编辑页按所选发票类型显示默认材料</span>
          </div>

          <div className="template-types">
            {draft.invoiceTypes.map((type, index) => {
              const availableMaterials = draft.materials.filter(
                (label) => !type.defaultMaterials.includes(label),
              );
              return (
                <div className="template-type" key={index}>
                  <div className="template-type-head">
                    <input
                      className="input"
                      value={type.name}
                      onChange={(event) =>
                        updateType(index, (current) => ({
                          ...current,
                          name: event.target.value,
                        }))
                      }
                      placeholder="发票类型名称"
                      maxLength={TEMPLATE_LIMITS.invoiceTypeName}
                      aria-label={`发票类型 ${index + 1} 名称`}
                      autoComplete="off"
                    />
                    <button
                      type="button"
                      className="link-button link-button--danger"
                      onClick={() => handleTypeRemove(index)}
                      disabled={draft.invoiceTypes.length <= 1}
                    >
                      删除类型
                    </button>
                  </div>

                  <div className="template-type-label">默认材料</div>
                  <div className="template-chip-list">
                    {type.defaultMaterials.length === 0 && (
                      <span className="template-empty">暂无默认材料</span>
                    )}
                    {type.defaultMaterials.map((label) => (
                      <span className="template-chip" key={label}>
                        {label}
                        <button
                          type="button"
                          onClick={() => handleDefaultRemove(index, label)}
                          aria-label={`移除 ${type.name || '该类型'} 的默认材料 ${label}`}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>

                  {availableMaterials.length > 0 ? (
                    <select
                      className="select template-default-select"
                      value=""
                      onChange={(event) => {
                        handleDefaultAdd(index, event.target.value);
                      }}
                      aria-label={`为 ${type.name || '当前发票类型'} 添加默认材料`}
                    >
                      <option value="">添加默认材料…</option>
                      {availableMaterials.map((label) => (
                        <option key={label} value={label}>
                          {label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="template-empty">已加入全部材料类型</span>
                  )}
                </div>
              );
            })}
          </div>

          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={handleTypeAdd}
          >
            添加发票类型
          </button>
        </section>
      </div>
    </Modal>
  );
}

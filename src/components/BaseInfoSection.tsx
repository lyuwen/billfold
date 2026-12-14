import { useId } from 'react';
import type { ArchiveRecord, ArchiveTemplate, Platform } from '../types';
import { RECORD_FIELD_MAX_LENGTH } from '../constants';
import { hasInvalidFilenameCharacters, namingTemplateUsesToken } from '../lib/naming';

interface BaseInfoSectionProps {
  record: ArchiveRecord;
  template: ArchiveTemplate;
  onUpdate: (updater: (record: ArchiveRecord) => ArchiveRecord) => void;
  suggestions: {
    campuses: string[];
    companies: string[];
    products: string[];
  };
}

const PLATFORM_OPTIONS: { value: Platform; label: string }[] = [
  { value: 'provincial', label: '省平台' },
  { value: 'non-provincial', label: '非省平台' },
];

export function BaseInfoSection({
  record,
  template,
  onUpdate,
  suggestions,
}: BaseInfoSectionProps) {
  const idPrefix = useId().replace(/:/g, '');
  const campusListId = `${idPrefix}-campuses`;
  const companyListId = `${idPrefix}-companies`;
  const productListId = `${idPrefix}-products`;
  const invoiceTypeNames = template.invoiceTypes.map((type) => type.name);
  const invoiceTypeRequired = namingTemplateUsesToken(
    template.namingTemplate,
    '发票类型',
  );

  const handlePlatformKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const direction = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
    const currentIndex = PLATFORM_OPTIONS.findIndex((option) => option.value === record.platform);
    const nextIndex =
      currentIndex === -1
        ? direction === 1
          ? 0
          : PLATFORM_OPTIONS.length - 1
        : (currentIndex + direction + PLATFORM_OPTIONS.length) % PLATFORM_OPTIONS.length;
    onUpdate((current) => ({ ...current, platform: PLATFORM_OPTIONS[nextIndex].value }));
    event.currentTarget
      .querySelectorAll<HTMLButtonElement>('.segment')
      [nextIndex]?.focus();
  };

  return (
    <section className="editor-section">
      <div className="section-head">
        <h2>基础信息</h2>
      </div>
      <div className="field-grid">
        <div className="field">
          <label className="field-label" htmlFor={`${idPrefix}-campus`}>
            院区<span className="req">*</span>
          </label>
          <input
            id={`${idPrefix}-campus`}
            className="input"
            value={record.campus}
            onChange={(event) =>
              onUpdate((current) => ({ ...current, campus: event.target.value }))
            }
            placeholder="东院区"
            maxLength={RECORD_FIELD_MAX_LENGTH.campus}
            autoComplete="off"
            list={campusListId}
            aria-required="true"
          />
          <datalist id={campusListId}>
            {suggestions.campuses.map((value) => (
              <option value={value} key={value} />
            ))}
          </datalist>
          {hasInvalidFilenameCharacters(record.campus) && (
            <p className="field-note">文件名中的非法字符会替换为下划线。</p>
          )}
        </div>

        <div className="field">
          <span className="field-label" id={`${idPrefix}-platform-label`}>
            平台<span className="req">*</span>
          </span>
          <div
            className="segmented"
            role="radiogroup"
            aria-labelledby={`${idPrefix}-platform-label`}
            onKeyDown={handlePlatformKeyDown}
          >
            {PLATFORM_OPTIONS.map((option) => {
              const selected = record.platform === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  tabIndex={
                    selected || (!record.platform && option.value === 'provincial') ? 0 : -1
                  }
                  className={`segment ${selected ? 'segment--active' : ''}`}
                  onClick={() =>
                    onUpdate((current) => ({ ...current, platform: option.value }))
                  }
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="field">
          <label className="field-label" htmlFor={`${idPrefix}-company`}>
            公司名<span className="req">*</span>
          </label>
          <input
            id={`${idPrefix}-company`}
            className="input"
            value={record.company}
            onChange={(event) =>
              onUpdate((current) => ({ ...current, company: event.target.value }))
            }
            placeholder="康明医疗"
            maxLength={RECORD_FIELD_MAX_LENGTH.company}
            autoComplete="off"
            list={companyListId}
            aria-required="true"
          />
          <datalist id={companyListId}>
            {suggestions.companies.map((value) => (
              <option value={value} key={value} />
            ))}
          </datalist>
          {hasInvalidFilenameCharacters(record.company) && (
            <p className="field-note">文件名中的非法字符会替换为下划线。</p>
          )}
        </div>

        <div className="field">
          <label className="field-label" htmlFor={`${idPrefix}-product`}>
            商品名<span className="req">*</span>
          </label>
          <input
            id={`${idPrefix}-product`}
            className="input"
            value={record.product}
            onChange={(event) =>
              onUpdate((current) => ({ ...current, product: event.target.value }))
            }
            placeholder="彩超"
            maxLength={RECORD_FIELD_MAX_LENGTH.product}
            autoComplete="off"
            list={productListId}
            aria-required="true"
          />
          <datalist id={productListId}>
            {suggestions.products.map((value) => (
              <option value={value} key={value} />
            ))}
          </datalist>
          {hasInvalidFilenameCharacters(record.product) && (
            <p className="field-note">文件名中的非法字符会替换为下划线。</p>
          )}
        </div>

        <div className="field field--invoice-type">
          <label className="field-label" htmlFor={`${idPrefix}-invoice-type`}>
            发票类型
            {invoiceTypeRequired && <span className="req">*</span>}
          </label>
          <select
            id={`${idPrefix}-invoice-type`}
            className="select"
            value={record.invoiceType}
            onChange={(event) =>
              onUpdate((current) => ({ ...current, invoiceType: event.target.value }))
            }
            aria-required={invoiceTypeRequired}
          >
            <option value="">未选择</option>
            {invoiceTypeNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
            {record.invoiceType && !invoiceTypeNames.includes(record.invoiceType) && (
              <option value={record.invoiceType}>{record.invoiceType}（不在模板中）</option>
            )}
          </select>
        </div>
      </div>
    </section>
  );
}

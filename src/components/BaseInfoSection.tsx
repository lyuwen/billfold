import { useId } from 'react';
import type { ArchiveRecord, Platform } from '../types';
import { RECORD_FIELD_MAX_LENGTH } from '../constants';
import { hasInvalidFilenameCharacters } from '../lib/naming';

interface BaseInfoSectionProps {
  record: ArchiveRecord;
  onUpdate: (updater: (record: ArchiveRecord) => ArchiveRecord) => void;
  suggestions: {
    campuses: string[];
    companies: string[];
    products: string[];
  };
}

const ILLEGAL_CHARACTER_NOTE =
  '文件名里不能出现 / \\ : * ? " < > | 这些字符，导出时会自动替换为下划线。';

function RequiredMark() {
  return (
    <span className="required-mark" aria-hidden="true">
      *
    </span>
  );
}

function FieldNote({ value }: { value: string }) {
  if (!hasInvalidFilenameCharacters(value)) return null;
  return <p className="field-note field-note--warning">{ILLEGAL_CHARACTER_NOTE}</p>;
}

const PLATFORM_OPTIONS: { value: Platform; label: string; hint: string }[] = [
  { value: 'provincial', label: '省平台', hint: '省平台采购' },
  { value: 'non-provincial', label: '非省平台', hint: '非省平台采购' },
];

export function BaseInfoSection({ record, onUpdate, suggestions }: BaseInfoSectionProps) {
  const idPrefix = useId().replace(/:/g, '');
  const campusListId = `${idPrefix}-campuses`;
  const companyListId = `${idPrefix}-companies`;
  const productListId = `${idPrefix}-products`;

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
    const nextOption = PLATFORM_OPTIONS[nextIndex];
    onUpdate((current) => ({ ...current, platform: nextOption.value }));
    event.currentTarget
      .querySelectorAll<HTMLButtonElement>('.segment')
      [nextIndex]?.focus();
  };

  return (
    <section className="panel editor-panel" aria-labelledby={`${idPrefix}-base-title`}>
      <header className="panel-head">
        <div>
          <p className="panel-kicker">01 · 基础信息</p>
          <h2 id={`${idPrefix}-base-title`}>先给这套材料起个名字</h2>
        </div>
        <p className="panel-hint">这四个字段会直接进入文件名</p>
      </header>

      <div className="field-grid">
        <div className="field">
          <label className="field-label" htmlFor={`${idPrefix}-campus`}>
            院区 <RequiredMark />
          </label>
          <input
            id={`${idPrefix}-campus`}
            className="text-input"
            value={record.campus}
            onChange={(event) => onUpdate((current) => ({ ...current, campus: event.target.value }))}
            placeholder="例如：东院区"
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
          <FieldNote value={record.campus} />
        </div>

        <fieldset className="field field--platform">
          <legend className="field-label">
            平台类型 <RequiredMark />
          </legend>
          <div
            className="segmented"
            role="radiogroup"
            aria-label="平台类型"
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
                  tabIndex={selected || (!record.platform && option.value === 'provincial') ? 0 : -1}
                  className={`segment ${selected ? 'segment--selected' : ''}`}
                  onClick={() =>
                    onUpdate((current) => ({
                      ...current,
                      platform: option.value,
                    }))
                  }
                >
                  <span>{option.label}</span>
                  <small>{option.hint}</small>
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="field">
          <label className="field-label" htmlFor={`${idPrefix}-company`}>
            公司名 <RequiredMark />
          </label>
          <input
            id={`${idPrefix}-company`}
            className="text-input"
            value={record.company}
            onChange={(event) => onUpdate((current) => ({ ...current, company: event.target.value }))}
            placeholder="例如：康明医疗"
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
          <FieldNote value={record.company} />
        </div>

        <div className="field">
          <label className="field-label" htmlFor={`${idPrefix}-product`}>
            商品名 <RequiredMark />
          </label>
          <input
            id={`${idPrefix}-product`}
            className="text-input"
            value={record.product}
            onChange={(event) => onUpdate((current) => ({ ...current, product: event.target.value }))}
            placeholder="例如：彩超"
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
          <FieldNote value={record.product} />
        </div>
      </div>
    </section>
  );
}

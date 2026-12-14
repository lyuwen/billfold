import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_NAMING_TEMPLATE, MATERIAL_LABELS } from '../constants';
import {
  DEFAULT_TEMPLATE,
  loadStoredTemplate,
  normalizeArchiveTemplate,
  serializeTemplate,
} from './template';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('archive template validation', () => {
  it('accepts the built-in default template unchanged', () => {
    const result = normalizeArchiveTemplate(DEFAULT_TEMPLATE);
    expect(result.errors).toEqual([]);
    expect(result.template).toEqual(DEFAULT_TEMPLATE);
  });

  it('accepts a complete custom JSON template', () => {
    const result = normalizeArchiveTemplate({
      version: 1,
      name: '设备采购模板',
      namingTemplate: '{发票类型}-{公司名}-{材料}{编号}.{扩展名}',
      materials: ['入库单', '验收报告', '合格证明'],
      invoiceTypes: [
        { name: '设备采购', defaultMaterials: ['入库单', '验收报告'] },
        { name: '服务采购', defaultMaterials: ['验收报告'] },
      ],
    });
    expect(result.errors).toEqual([]);
    expect(result.template).toEqual({
      version: 1,
      name: '设备采购模板',
      namingTemplate: '{发票类型}-{公司名}-{材料}{编号}.{扩展名}',
      materials: ['入库单', '验收报告', '合格证明'],
      invoiceTypes: [
        { name: '设备采购', defaultMaterials: ['入库单', '验收报告'] },
        { name: '服务采购', defaultMaterials: ['验收报告'] },
      ],
    });
  });

  it('allows the naming and materials sections to be omitted', () => {
    const result = normalizeArchiveTemplate({
      invoiceTypes: [
        { name: '设备采购', defaultMaterials: ['入库单', '验收报告'] },
      ],
    });
    expect(result.errors).toEqual([]);
    expect(result.template?.namingTemplate).toBe(DEFAULT_NAMING_TEMPLATE);
    expect(result.template?.name).toBe('自定义模板');
    expect(result.template?.materials).toEqual([...MATERIAL_LABELS]);
  });

  it('requires at least one invoice type and one material type', () => {
    expect(
      normalizeArchiveTemplate({ invoiceTypes: [], materials: ['入库单'] }).errors,
    ).toContain('invoiceTypes 至少需要一个发票类型');
    expect(
      normalizeArchiveTemplate({
        invoiceTypes: [{ name: '设备采购', defaultMaterials: [] }],
        materials: [],
      }).errors,
    ).toContain('至少保留一个材料类型');
  });

  it('rejects a default material that is not in the materials list', () => {
    const result = normalizeArchiveTemplate({
      materials: ['入库单'],
      invoiceTypes: [{ name: '设备采购', defaultMaterials: ['合格证明'] }],
    });
    expect(result.template).toBeNull();
    expect(result.errors).toContain(
      '发票类型「设备采购」的默认材料「合格证明」不在 materials 列表中',
    );
  });

  it('rejects unknown naming fields and invalid material labels', () => {
    const result = normalizeArchiveTemplate({
      namingTemplate: '{日期}-{材料}{编号}.{扩展名}',
      materials: ['入库单', '发票', '合格/证明', '入库单'],
      invoiceTypes: [{ name: '设备采购', defaultMaterials: [] }],
    });
    expect(result.template).toBeNull();
    expect(result.errors).toContain('命名模板：未知字段：{日期}');
    expect(result.errors).toContain('材料类型「发票」：“发票”不能作为辅助材料类型');
    expect(result.errors).toContain('材料类型「合格/证明」：材料名称不能包含 / \\ : * ? " < > |');
    expect(result.errors).toContain('材料类型重复：入库单');
  });

  it('rejects duplicate invoice types and unsupported versions', () => {
    const result = normalizeArchiveTemplate({
      version: 2,
      invoiceTypes: [
        { name: '设备采购', defaultMaterials: [] },
        { name: '设备采购', defaultMaterials: [] },
      ],
    });
    expect(result.template).toBeNull();
    expect(result.errors).toContain('只支持 version: 1 的模板');
    expect(result.errors).toContain('发票类型重复：设备采购');
  });

  it('round-trips the canonical JSON form', () => {
    const result = normalizeArchiveTemplate(
      JSON.parse(serializeTemplate(DEFAULT_TEMPLATE)),
    );
    expect(result.errors).toEqual([]);
    expect(result.template).toEqual(DEFAULT_TEMPLATE);
  });
});

describe('template persistence', () => {
  it('falls back to the default when local storage is missing or invalid', () => {
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => '{not-json',
        setItem: vi.fn(),
      },
    });
    expect(loadStoredTemplate()).toEqual(DEFAULT_TEMPLATE);
  });
});

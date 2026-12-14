import { describe, expect, it } from 'vitest';
import { MATERIAL_LABELS } from '../constants';
import type { ArchiveRecord, Attachment, NamingConfig, Platform } from '../types';
import { buildExportPlan } from './export-plan';

function file(name: string, type = 'image/jpeg'): Blob {
  return new Blob([`content:${name}`], { type });
}

function attachment(
  id: string,
  kind: Attachment['kind'],
  label: string,
  fileName: string,
): Attachment {
  const blob = file(fileName, fileName.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
  return {
    id,
    kind,
    label,
    fileName,
    mimeType: blob.type,
    size: blob.size,
    blob,
    addedAt: 1,
  };
}

function record(
  id: string,
  overrides: Partial<ArchiveRecord> = {},
): ArchiveRecord {
  return {
    id,
    campus: '东院区',
    platform: 'non-provincial',
    company: '康明医疗',
    product: '彩超',
    invoiceType: '',
    attachments: [attachment(`${id}-invoice`, 'invoice', '发票', 'invoice.png')],
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

describe('buildExportPlan', () => {
  it('produces one flat, correctly numbered set of files for a complete record', () => {
    const complete = record('complete', {
      attachments: [
        attachment('inv', 'invoice', '发票', 'invoice.png'),
        attachment('in-1', 'material', '入库单', 'in-1.jpg'),
        attachment('acc', 'material', '验收报告', 'accept.jpg'),
        attachment('in-2', 'material', '入库单', 'in-2.jpg'),
        attachment('delivery', 'material', '送货单', 'delivery.pdf'),
        attachment('custom-1', 'material', '消毒记录', 'disinfect.jpg'),
      ],
    });
    const incomplete = record('incomplete', {
      company: '待补充公司',
      product: '',
      platform: '' as Platform | '',
      attachments: [],
    });

    const plan = buildExportPlan([complete, incomplete]);

    expect(plan.files.map((entry) => entry.fileName)).toEqual([
      '东院区非省平台康明医疗彩超-发票1.png',
      '东院区非省平台康明医疗彩超-入库单1.jpg',
      '东院区非省平台康明医疗彩超-入库单2.jpg',
      '东院区非省平台康明医疗彩超-验收报告1.jpg',
      '东院区非省平台康明医疗彩超-送货单1.pdf',
      '东院区非省平台康明医疗彩超-消毒记录1.jpg',
    ]);
    expect(plan.records).toHaveLength(1);
    expect(plan.records[0].files).toHaveLength(6);
    expect(plan.skipped).toHaveLength(1);
    expect(plan.skipped[0].issues.join('；')).toContain('请填写商品名');
    expect(plan.skipped[0].issues.join('；')).toContain('需要添加一张发票');
    expect(plan.renamedCount).toBe(0);
  });

  it('is stable across records ordered by creation time', () => {
    const later = record('later', {
      campus: '西院区',
      platform: 'provincial',
      company: '华信医疗',
      product: '监护仪',
      createdAt: 20,
      attachments: [attachment('later-invoice', 'invoice', '发票', 'later.jpg')],
    });
    const earlier = record('earlier', {
      createdAt: 10,
      attachments: [
        attachment('earlier-invoice', 'invoice', '发票', 'earlier.jpg'),
        attachment('earlier-in', 'material', '入库单', 'in.jpg'),
      ],
    });
    const plan = buildExportPlan([later, earlier]);
    expect(plan.records.map((entry) => entry.recordId)).toEqual(['earlier', 'later']);
    expect(plan.files.map((entry) => entry.fileName)).toEqual([
      '东院区非省平台康明医疗彩超-发票1.jpg',
      '东院区非省平台康明医疗彩超-入库单1.jpg',
      '西院区省平台华信医疗监护仪-发票1.jpg',
    ]);
  });

  it('adds a visible suffix instead of overwriting duplicate output names', () => {
    const first = record('first', { createdAt: 1 });
    const second = record('second', {
      createdAt: 2,
      attachments: [
        attachment('second-invoice', 'invoice', '发票', 'invoice.png'),
        attachment('second-in', 'material', '入库单', 'in.jpg'),
      ],
    });
    const firstWithMaterial = {
      ...first,
      attachments: [...first.attachments, attachment('first-in', 'material', '入库单', 'in.jpg')],
    };
    const plan = buildExportPlan([firstWithMaterial, second]);
    expect(plan.files.map((entry) => entry.fileName)).toEqual([
      '东院区非省平台康明医疗彩超-发票1.png',
      '东院区非省平台康明医疗彩超-入库单1.jpg',
      '东院区非省平台康明医疗彩超-发票1(2).png',
      '东院区非省平台康明医疗彩超-入库单1(2).jpg',
    ]);
    expect(plan.renamedCount).toBe(2);
    expect(plan.warnings).toHaveLength(2);
  });

  it('does not collide when two distinct records share the same file name', () => {
    const first = record('first', { createdAt: 1 });
    const second = record('second', {
      createdAt: 2,
      campus: '东院区',
      company: '康明医疗',
      product: '彩超',
      platform: 'non-provincial',
    });
    const plan = buildExportPlan([first, second]);
    expect(plan.renamedCount).toBe(1);
    expect(new Set(plan.files.map((entry) => entry.fileName)).size).toBe(2);
  });

  it('skips records whose generated names exceed the configured byte limit', () => {
    const long = record('long', {
      company: '很长的公司名称'.repeat(10),
      product: '很长的商品名称'.repeat(10),
    });
    const plan = buildExportPlan([long]);
    expect(plan.files).toHaveLength(0);
    expect(plan.skipped).toHaveLength(1);
    expect(plan.skipped[0].issues.join('')).toContain('文件名过长');
  });

  it('exports an invoice-only record', () => {
    const plan = buildExportPlan([record('invoice-only')]);
    expect(plan.files.map((entry) => entry.fileName)).toEqual([
      '东院区非省平台康明医疗彩超-发票1.png',
    ]);
    expect(plan.records[0].files[0].blob).toBeInstanceOf(Blob);
  });

  it('uses the active naming template and material order', () => {
    const custom = record('custom', {
      invoiceType: '设备采购',
      attachments: [
        attachment('inv', 'invoice', '发票', 'invoice.png'),
        attachment('in', 'material', '入库单', 'in.jpg'),
        attachment('report', 'material', '验收报告', 'report.jpg'),
      ],
    });
    const naming: NamingConfig = {
      namingTemplate: '{发票类型}_{材料}{编号}.{扩展名}',
      materials: [...MATERIAL_LABELS],
    };
    const plan = buildExportPlan([custom], naming);
    expect(plan.files.map((entry) => entry.fileName)).toEqual([
      '设备采购_发票1.png',
      '设备采购_入库单1.jpg',
      '设备采购_验收报告1.jpg',
    ]);
  });

  it('skips a record missing the invoice type when the naming template uses it', () => {
    const missingType = record('missing-type', {
      invoiceType: '',
      company: '待补充类型',
    });
    const naming: NamingConfig = {
      namingTemplate: '{发票类型}-{材料}{编号}.{扩展名}',
      materials: [...MATERIAL_LABELS],
    };
    const plan = buildExportPlan([missingType], naming);
    expect(plan.files).toHaveLength(0);
    expect(plan.skipped).toHaveLength(1);
    expect(plan.skipped[0].issues).toContain('请选择发票类型');
  });
});

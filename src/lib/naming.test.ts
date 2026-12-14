import { describe, expect, it } from 'vitest';
import { DEFAULT_NAMING_TEMPLATE, MATERIAL_LABELS } from '../constants';
import type { ArchiveRecord, Attachment, NamingConfig } from '../types';
import {
  DEFAULT_NAMING_CONFIG,
  fileExtension,
  groupMaterials,
  isRecordEmpty,
  isRecordReady,
  listRecordFiles,
  namingTemplateUsesToken,
  parseNamingTemplate,
  platformName,
  renderNamingFileName,
  sanitizeFilenamePart,
  validateRecord,
} from './naming';

function attachment(
  id: string,
  kind: Attachment['kind'],
  label: string,
  fileName: string,
): Attachment {
  const blob = new Blob(['x'], {
    type: fileName.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg',
  });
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

function record(overrides: Partial<ArchiveRecord> = {}): ArchiveRecord {
  return {
    id: 'rec-1',
    campus: '东院区',
    platform: 'non-provincial',
    company: '康明医疗',
    product: '彩超',
    invoiceType: '',
    attachments: [],
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

const namingConfig = (namingTemplate: string): NamingConfig => ({
  namingTemplate,
  materials: [...MATERIAL_LABELS],
});

const values = (overrides: Partial<ArchiveRecord> = {}) => {
  const source = record(overrides);
  return {
    campus: source.campus,
    platform: source.platform,
    company: source.company,
    product: source.product,
    invoiceType: source.invoiceType,
  };
};

describe('filename parts', () => {
  it('replaces characters that file systems reject and trims edge dots', () => {
    expect(sanitizeFilenamePart('  康明/医疗:集团.  ')).toBe('康明_医疗_集团');
    expect(sanitizeFilenamePart('a\\b*c?d"e<f>g|h')).toBe('a_b_c_d_e_f_g_h');
    expect(sanitizeFilenamePart('.. 东院区 ..')).toBe('东院区');
    expect(sanitizeFilenamePart('A\u0000B')).toBe('AB');
  });

  it('labels platform values', () => {
    expect(platformName('non-provincial')).toBe('非省平台');
    expect(platformName('provincial')).toBe('省平台');
    expect(platformName('')).toBe('');
  });

  it('keeps a sane original extension and otherwise infers from the MIME type', () => {
    expect(fileExtension('photo.HEIC', 'image/jpeg')).toBe('heic');
    expect(fileExtension('scan', 'image/png')).toBe('png');
    expect(fileExtension('发票.PDF')).toBe('pdf');
    expect(fileExtension('file.weird-ext', 'application/pdf')).toBe('weirdext');
    expect(fileExtension('unknown', 'application/octet-stream')).toBe('bin');
  });
});

describe('naming templates', () => {
  it('renders the default template with a per-label sequence number', () => {
    expect(
      renderNamingFileName(DEFAULT_NAMING_TEMPLATE, values(), '入库单', 2, 'jpg'),
    ).toBe('东院区非省平台康明医疗彩超-入库单2.jpg');
    expect(
      renderNamingFileName(DEFAULT_NAMING_TEMPLATE, values(), '发票', 1, 'pdf'),
    ).toBe('东院区非省平台康明医疗彩超-发票1.pdf');
  });

  it('supports reordering fields and including the invoice type', () => {
    const template = '{发票类型}-{公司名}_{商品名}-{材料}{编号}.{扩展名}';
    expect(
      renderNamingFileName(template, values({ invoiceType: '设备采购' }), '验收报告', 3, 'PDF'),
    ).toBe('设备采购-康明医疗_彩超-验收报告3.pdf');
  });

  it('appends the original extension when the template omits {扩展名}', () => {
    expect(
      renderNamingFileName('{公司名}-{材料}{编号}', values(), '入库单', 1, 'PNG'),
    ).toBe('康明医疗-入库单1.png');
  });

  it('sanitizes field values and template output', () => {
    const template = '{院区}/{公司名}-{材料}{编号}.{扩展名}';
    expect(
      renderNamingFileName(
        '{院区}_{公司名}-{材料}{编号}.{扩展名}',
        values({ campus: '东/院:区', company: ' .康明. ' }),
        '入/库单',
        1,
        'jpg',
      ),
    ).toBe('东_院_区_康明-入_库单1.jpg');
    expect(parseNamingTemplate(template).errors).toContain(
      '命名模板中包含文件名不允许的字符',
    );
  });

  it('reports unknown fields, missing fields, and malformed braces', () => {
    expect(parseNamingTemplate('{日期}-{材料}').errors).toContain('未知字段：{日期}');
    expect(parseNamingTemplate('').errors).toContain('命名模板不能为空');
    expect(parseNamingTemplate('{院区').errors).toContain('花括号格式不正确');
    expect(parseNamingTemplate('固定前缀').errors).toContain(
      '命名模板至少需要一个字段，例如 {材料}',
    );
  });

  it('detects whether an invoice type token is part of a template', () => {
    expect(namingTemplateUsesToken('{院区}{发票类型}', '发票类型')).toBe(true);
    expect(namingTemplateUsesToken(DEFAULT_NAMING_TEMPLATE, '发票类型')).toBe(false);
  });
});

describe('material grouping and numbering', () => {
  const attachments = [
    attachment('a1', 'invoice', '发票', 'invoice.png'),
    attachment('a2', 'material', '入库单', 'in-1.jpg'),
    attachment('a3', 'material', '验收报告', 'accept.jpg'),
    attachment('a4', 'material', '入库单', 'in-2.jpg'),
    attachment('a5', 'material', '消毒记录', 'disinfect.jpg'),
    attachment('a6', 'material', '消毒记录', 'disinfect-2.jpg'),
  ];

  it('puts the standard material types before custom types', () => {
    expect(groupMaterials(attachments).map((group) => group.label)).toEqual([
      '入库单',
      '验收报告',
      '消毒记录',
    ]);
    expect(groupMaterials(attachments)[0].attachments.map((item) => item.fileName)).toEqual([
      'in-1.jpg',
      'in-2.jpg',
    ]);
  });

  it('respects a custom material order', () => {
    expect(groupMaterials(attachments, ['验收报告', '入库单']).map((group) => group.label)).toEqual([
      '验收报告',
      '入库单',
      '消毒记录',
    ]);
  });

  it('numbers the invoice first and restarts numbering for every material label', () => {
    const files = listRecordFiles(record({ attachments }));
    expect(files.map((entry) => entry.fileName)).toEqual([
      '东院区非省平台康明医疗彩超-发票1.png',
      '东院区非省平台康明医疗彩超-入库单1.jpg',
      '东院区非省平台康明医疗彩超-入库单2.jpg',
      '东院区非省平台康明医疗彩超-验收报告1.jpg',
      '东院区非省平台康明医疗彩超-消毒记录1.jpg',
      '东院区非省平台康明医疗彩超-消毒记录2.jpg',
    ]);
    expect(files.map((entry) => entry.index)).toEqual([1, 1, 2, 1, 1, 2]);
  });

  it('uses a custom naming template and custom material order', () => {
    const files = listRecordFiles(
      record({ invoiceType: '设备采购', attachments }),
      namingConfig('{发票类型}_{材料}{编号}.{扩展名}'),
    );
    expect(files.map((entry) => entry.fileName)).toEqual([
      '设备采购_发票1.png',
      '设备采购_入库单1.jpg',
      '设备采购_入库单2.jpg',
      '设备采购_验收报告1.jpg',
      '设备采购_消毒记录1.jpg',
      '设备采购_消毒记录2.jpg',
    ]);
  });
});

describe('record validation', () => {
  it('requires the four prefix fields and exactly one invoice', () => {
    const issues = validateRecord(
      record({ campus: '', platform: '', company: '', product: '' }),
    );
    expect(issues.map((issue) => issue.field)).toEqual([
      'campus',
      'platform',
      'company',
      'product',
      'invoice',
    ]);
  });

  it('requires an invoice type only when the naming template uses it', () => {
    const withInvoice = record({
      invoiceType: '',
      attachments: [attachment('inv', 'invoice', '发票', 'invoice.jpg')],
    });
    expect(validateRecord(withInvoice, DEFAULT_NAMING_CONFIG)).toEqual([]);
    expect(
      validateRecord(
        withInvoice,
        namingConfig('{发票类型}-{材料}{编号}.{扩展名}'),
      ),
    ).toEqual([{ field: 'invoiceType', message: '请选择发票类型' }]);
    expect(
      validateRecord(
        record({
          invoiceType: '设备采购',
          attachments: [attachment('inv', 'invoice', '发票', 'invoice.jpg')],
        }),
        namingConfig('{发票类型}-{材料}{编号}.{扩展名}'),
      ),
    ).toEqual([]);
  });

  it('considers a record with an invoice ready even when it has no auxiliary materials', () => {
    const valid = record({
      attachments: [attachment('inv', 'invoice', '发票', 'invoice.jpg')],
    });
    expect(validateRecord(valid)).toEqual([]);
    expect(isRecordReady(valid)).toBe(true);
  });

  it('reports more than one invoice as an issue', () => {
    const invalid = record({
      attachments: [
        attachment('inv-1', 'invoice', '发票', 'invoice-1.jpg'),
        attachment('inv-2', 'invoice', '发票', 'invoice-2.jpg'),
      ],
    });
    expect(validateRecord(invalid)).toEqual([
      { field: 'invoice', message: '每条归档只能保留一张发票' },
    ]);
  });

  it('recognises a truly blank draft, including an unselected invoice type', () => {
    expect(
      isRecordEmpty(
        record({ campus: '', platform: '', company: '', product: '', attachments: [] }),
      ),
    ).toBe(true);
    expect(isRecordEmpty(record({ attachments: [] }))).toBe(false);
    expect(
      isRecordEmpty(
        record({
          campus: '',
          platform: '',
          company: '',
          product: '',
          invoiceType: '设备采购',
          attachments: [],
        }),
      ),
    ).toBe(false);
  });
});

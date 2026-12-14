import { describe, expect, it } from 'vitest';
import type { ArchiveRecord, Attachment } from '../types';
import {
  fileExtension,
  formatFileName,
  groupMaterials,
  isRecordEmpty,
  isRecordReady,
  listRecordFiles,
  platformName,
  recordBaseName,
  recordBaseNamePreview,
  sanitizeFilenamePart,
  validateRecord,
} from './naming';

function attachment(
  id: string,
  kind: Attachment['kind'],
  label: string,
  fileName: string,
): Attachment {
  const blob = new Blob(['x'], { type: fileName.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg' });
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
    attachments: [],
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

describe('filename parts', () => {
  it('replaces characters that file systems reject and trims edge dots', () => {
    expect(sanitizeFilenamePart('  康明/医疗:集团.  ')).toBe('康明_医疗_集团');
    expect(sanitizeFilenamePart('a\\b*c?d"e<f>g|h')).toBe('a_b_c_d_e_f_g_h');
    expect(sanitizeFilenamePart('.. 东院区 ..')).toBe('东院区');
    expect(sanitizeFilenamePart('A\u0000B')).toBe('AB');
  });

  it('joins the four prefix fields without adding separators', () => {
    expect(recordBaseName(record())).toBe('东院区非省平台康明医疗彩超');
    expect(recordBaseName(record({ platform: 'provincial' }))).toBe('东院区省平台康明医疗彩超');
    expect(platformName('non-provincial')).toBe('非省平台');
    expect(platformName('provincial')).toBe('省平台');
    expect(platformName('')).toBe('');
  });

  it('shows readable placeholders while a record is still being filled in', () => {
    const partial = record({ campus: '', platform: '', company: '康明医疗', product: '' });
    expect(recordBaseNamePreview(partial)).toBe('〔院区〕〔平台〕康明医疗〔商品名〕');
  });

  it('formats a material file name with a per-label sequence number', () => {
    const base = recordBaseName(record());
    expect(formatFileName(base, '入库单', 2, 'jpg')).toBe(
      '东院区非省平台康明医疗彩超-入库单2.jpg',
    );
    expect(formatFileName(base, '发票', 1, 'pdf')).toBe(
      '东院区非省平台康明医疗彩超-发票1.pdf',
    );
  });

  it('keeps a sane original extension and otherwise infers from the MIME type', () => {
    expect(fileExtension('photo.HEIC', 'image/jpeg')).toBe('heic');
    expect(fileExtension('scan', 'image/png')).toBe('png');
    expect(fileExtension('发票.PDF')).toBe('pdf');
    expect(fileExtension('file.weird-ext', 'application/pdf')).toBe('weirdext');
    expect(fileExtension('unknown', 'application/octet-stream')).toBe('bin');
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

  it('recognises a truly blank draft', () => {
    expect(
      isRecordEmpty(
        record({ campus: '', platform: '', company: '', product: '', attachments: [] }),
      ),
    ).toBe(true);
    expect(isRecordEmpty(record({ attachments: [] }))).toBe(false);
  });
});

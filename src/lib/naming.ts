import {
  INVOICE_LABEL,
  MATERIAL_LABELS,
  MAX_FILENAME_UTF8_BYTES,
} from '../constants';
import type {
  ArchiveRecord,
  Attachment,
  MaterialGroup,
  Platform,
  RecordIssue,
} from '../types';

// Characters that Windows, macOS, and Linux do not accept in filenames.
const INVALID_FILENAME_CHARACTERS = /[\\/:*?"<>|]/;
const INVALID_FILENAME_CHARACTERS_GLOBAL = /[\\/:*?"<>|]/g;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS_GLOBAL = /[\u0000-\u001f\u007f]/g;

export function platformName(platform: Platform | '' | undefined): string {
  if (platform === 'provincial') return '省平台';
  if (platform === 'non-provincial') return '非省平台';
  return '';
}

export function hasInvalidFilenameCharacters(value: string): boolean {
  return INVALID_FILENAME_CHARACTERS.test(value) || /[\u0000-\u001f\u007f]/.test(value);
}

export function hasControlCharacters(value: string): boolean {
  return /[\u0000-\u001f\u007f]/.test(value);
}

/** Makes one filename component safe without dropping meaningful text. */
export function sanitizeFilenamePart(value: string): string {
  return value
    .normalize('NFC')
    .replace(INVALID_FILENAME_CHARACTERS_GLOBAL, '_')
    .replace(CONTROL_CHARACTERS_GLOBAL, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, '');
}

/** The campus + platform + company + product portion of an exported name. */
export function recordBaseName(record: ArchiveRecord): string {
  return [
    sanitizeFilenamePart(record.campus),
    platformName(record.platform),
    sanitizeFilenamePart(record.company),
    sanitizeFilenamePart(record.product),
  ].join('');
}

export function recordBaseNamePreview(record: ArchiveRecord): string {
  const campus = sanitizeFilenamePart(record.campus) || '〔院区〕';
  const platform = platformName(record.platform) || '〔平台〕';
  const company = sanitizeFilenamePart(record.company) || '〔公司名〕';
  const product = sanitizeFilenamePart(record.product) || '〔商品名〕';
  return `${campus}${platform}${company}${product}`;
}

export function recordDisplayTitle(record: ArchiveRecord): string {
  const company = record.company.trim();
  const product = record.product.trim();
  if (company && product) return `${company} · ${product}`;
  if (company) return company;
  if (product) return product;
  return '未完成归档';
}

export function recordDisplaySubtitle(record: ArchiveRecord): string {
  return [record.campus.trim(), platformName(record.platform)].filter(Boolean).join(' · ');
}

const MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/avif': 'avif',
  'image/tiff': 'tiff',
  'application/pdf': 'pdf',
};

export function extensionFromMime(mimeType: string | undefined): string {
  if (!mimeType) return '';
  return MIME_EXTENSIONS[mimeType.toLowerCase()] ?? '';
}

export function sanitizeExtension(extension: string): string {
  return extension.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10);
}

/** Preserve the original extension when it is sane; otherwise infer from MIME. */
export function fileExtension(fileName: string, mimeType?: string): string {
  const clean = fileName.trim();
  const dot = clean.lastIndexOf('.');
  if (dot > 0 && dot < clean.length - 1) {
    const fromName = sanitizeExtension(clean.slice(dot + 1));
    if (fromName) return fromName;
  }
  return sanitizeExtension(extensionFromMime(mimeType)) || 'bin';
}

export function stripExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(0, dot) : fileName;
}

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export function formatFileName(
  baseName: string,
  label: string,
  index: number,
  extension: string,
): string {
  const safeLabel = sanitizeFilenamePart(label) || '材料';
  return `${baseName}-${safeLabel}${index}.${sanitizeExtension(extension) || 'bin'}`;
}

const materialOrder = new Map<string, number>(MATERIAL_LABELS.map((label, index) => [label, index]));

export function sortMaterialLabels(labels: string[]): string[] {
  return [...labels].sort((a, b) => {
    const aIndex = materialOrder.get(a);
    const bIndex = materialOrder.get(b);
    if (aIndex !== undefined && bIndex !== undefined) return aIndex - bIndex;
    if (aIndex !== undefined) return -1;
    if (bIndex !== undefined) return 1;
    return 0;
  });
}

/** Material groups, standard categories first, preserving order inside each. */
export function groupMaterials(attachments: Attachment[]): MaterialGroup[] {
  const groups = new Map<string, Attachment[]>();
  for (const attachment of attachments) {
    if (attachment.kind !== 'material') continue;
    const label = attachment.label;
    const bucket = groups.get(label);
    if (bucket) bucket.push(attachment);
    else groups.set(label, [attachment]);
  }
  return sortMaterialLabels([...groups.keys()]).map((label) => ({
    label,
    attachments: groups.get(label) ?? [],
  }));
}

export function getInvoices(attachments: Attachment[]): Attachment[] {
  return attachments.filter((attachment) => attachment.kind === 'invoice');
}

export function getInvoice(attachments: Attachment[]): Attachment | null {
  return getInvoices(attachments)[0] ?? null;
}

export interface NamedFile {
  attachment: Attachment;
  label: string;
  index: number;
  fileName: string;
}

/**
 * The canonical set of names for a record. Invoices come first, then materials
 * in the standard category order; sequence numbers are per material label and
 * follow the order in which files were added.
 */
export function listRecordFiles(record: ArchiveRecord): NamedFile[] {
  const baseName = recordBaseName(record);
  const entries: NamedFile[] = [];
  const invoices = getInvoices(record.attachments);
  invoices.forEach((attachment, index) => {
    entries.push({
      attachment,
      label: INVOICE_LABEL,
      index: index + 1,
      fileName: formatFileName(
        baseName,
        INVOICE_LABEL,
        index + 1,
        fileExtension(attachment.fileName, attachment.mimeType),
      ),
    });
  });
  for (const group of groupMaterials(record.attachments)) {
    group.attachments.forEach((attachment, index) => {
      entries.push({
        attachment,
        label: group.label,
        index: index + 1,
        fileName: formatFileName(
          baseName,
          group.label,
          index + 1,
          fileExtension(attachment.fileName, attachment.mimeType),
        ),
      });
    });
  }
  return entries;
}

export function validateRecord(record: ArchiveRecord): RecordIssue[] {
  const issues: RecordIssue[] = [];
  if (!record.campus.trim()) issues.push({ field: 'campus', message: '请填写院区' });
  if (!record.platform) issues.push({ field: 'platform', message: '请选择省平台或非省平台' });
  if (!record.company.trim()) issues.push({ field: 'company', message: '请填写公司名' });
  if (!record.product.trim()) issues.push({ field: 'product', message: '请填写商品名' });

  const invoices = getInvoices(record.attachments);
  if (invoices.length === 0) {
    issues.push({ field: 'invoice', message: '需要添加一张发票' });
  } else if (invoices.length > 1) {
    issues.push({ field: 'invoice', message: '每条归档只能保留一张发票' });
  }

  const labels = new Set<string>();
  for (const attachment of record.attachments) {
    if (attachment.kind !== 'material') continue;
    const label = sanitizeFilenamePart(attachment.label);
    if (!label) {
      issues.push({ field: 'material', message: '有辅助材料缺少名称，请重新添加' });
      break;
    }
    labels.add(label);
  }
  for (const label of labels) {
    if (!materialOrder.has(label) && label === INVOICE_LABEL) {
      issues.push({ field: 'material', message: '“发票”只能作为发票添加' });
      break;
    }
  }
  return issues;
}

export function isRecordReady(record: ArchiveRecord): boolean {
  return validateRecord(record).length === 0;
}

export function isRecordEmpty(record: ArchiveRecord): boolean {
  return (
    record.campus.trim().length === 0 &&
    record.company.trim().length === 0 &&
    record.product.trim().length === 0 &&
    !record.platform &&
    record.attachments.length === 0
  );
}

/** A quick warning used by the editor's naming card. */
export function fileNameLengthWarning(record: ArchiveRecord): string | null {
  const entries = listRecordFiles(record);
  const tooLong = entries.find((entry) => utf8ByteLength(entry.fileName) > MAX_FILENAME_UTF8_BYTES);
  if (!tooLong) return null;
  return `文件名超过 ${MAX_FILENAME_UTF8_BYTES} 字节，请适当缩短院区、公司名或商品名`;
}

export function countFiles(record: ArchiveRecord): number {
  return record.attachments.length;
}

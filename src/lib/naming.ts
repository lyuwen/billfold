import {
  DEFAULT_NAMING_TEMPLATE,
  INVOICE_LABEL,
  MATERIAL_LABELS,
  MAX_FILENAME_UTF8_BYTES,
  NAMING_TOKENS,
} from '../constants';
import type {
  ArchiveRecord,
  Attachment,
  MaterialGroup,
  NamingConfig,
  Platform,
  RecordIssue,
} from '../types';

// Characters that Windows, macOS, and Linux do not accept in filenames.
const INVALID_FILENAME_CHARACTERS = /[\\/:*?"<>|]/;
const INVALID_FILENAME_CHARACTERS_GLOBAL = /[\\/:*?"<>|]/g;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS_GLOBAL = /[\u0000-\u001f\u007f]/g;
const NAMING_TOKEN_SET = new Set<string>(NAMING_TOKENS);
const TOKEN_PATTERN = /\{([^{}]+)\}/g;

export const DEFAULT_NAMING_CONFIG: NamingConfig = {
  namingTemplate: DEFAULT_NAMING_TEMPLATE,
  materials: [...MATERIAL_LABELS],
};

export interface NamingTemplatePart {
  type: 'literal' | 'token';
  value: string;
}

export interface ParsedNamingTemplate {
  parts: NamingTemplatePart[];
  errors: string[];
  tokens: string[];
}

export interface NamingValues {
  campus: string;
  platform: Platform | '';
  company: string;
  product: string;
  invoiceType: string;
}

export function platformName(platform: Platform | '' | undefined): string {
  if (platform === 'provincial') return '省平台';
  if (platform === 'non-provincial') return '非省平台';
  return '';
}

export function hasInvalidFilenameCharacters(value: string): boolean {
  return INVALID_FILENAME_CHARACTERS.test(value) || /[\u0000-\u001f\u007f]/.test(value);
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

export function recordDisplayTitle(record: ArchiveRecord): string {
  const company = record.company.trim();
  const product = record.product.trim();
  if (company && product) return `${company} · ${product}`;
  if (company) return company;
  if (product) return product;
  return '未完成归档';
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

/**
 * Parses a filename template. Tokens use braces, e.g. `{材料}`.
 * An extension token that is omitted is added automatically at the end.
 */
export function parseNamingTemplate(template: string): ParsedNamingTemplate {
  const parts: NamingTemplatePart[] = [];
  const errors: string[] = [];
  const tokens: string[] = [];

  const appendLiteral = (literal: string) => {
    if (!literal) return;
    if (/[{}]/.test(literal)) {
      errors.push('花括号格式不正确');
    }
    if (hasInvalidFilenameCharacters(literal)) {
      errors.push('命名模板中包含文件名不允许的字符');
    }
    parts.push({ type: 'literal', value: literal });
  };

  if (!template.trim()) {
    errors.push('命名模板不能为空');
  }

  let lastIndex = 0;
  TOKEN_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TOKEN_PATTERN.exec(template)) !== null) {
    if (match.index > lastIndex) {
      appendLiteral(template.slice(lastIndex, match.index));
    }
    const rawToken = match[1];
    const token = rawToken.trim();
    if (!token) {
      errors.push('占位符名称不能为空');
    } else if (!NAMING_TOKEN_SET.has(token)) {
      errors.push(`未知字段：{${rawToken}}`);
    } else {
      tokens.push(token);
    }
    parts.push({ type: 'token', value: token });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < template.length) {
    appendLiteral(template.slice(lastIndex));
  }
  if (!parts.some((part) => part.type === 'token')) {
    errors.push('命名模板至少需要一个字段，例如 {材料}');
  }

  return {
    parts,
    errors: [...new Set(errors)],
    tokens: [...new Set(tokens)],
  };
}

export function namingTemplateUsesToken(template: string, token: string): boolean {
  return parseNamingTemplate(template).tokens.includes(token);
}

function namingValuesFromRecord(record: ArchiveRecord): NamingValues {
  return {
    campus: record.campus,
    platform: record.platform,
    company: record.company,
    product: record.product,
    invoiceType: record.invoiceType,
  };
}

export function renderNamingFileName(
  namingTemplate: string,
  values: NamingValues,
  label: string,
  index: number,
  extension: string,
): string {
  const parsed = parseNamingTemplate(namingTemplate);
  const safeExtension = sanitizeExtension(extension) || 'bin';
  const safeLabel = sanitizeFilenamePart(label) || '材料';

  if (parsed.errors.length > 0) {
    return `${safeLabel}${index}.${safeExtension}`;
  }

  const tokenValues: Record<string, string> = {
    院区: sanitizeFilenamePart(values.campus),
    平台: platformName(values.platform),
    公司名: sanitizeFilenamePart(values.company),
    商品名: sanitizeFilenamePart(values.product),
    发票类型: sanitizeFilenamePart(values.invoiceType),
    材料: safeLabel,
    编号: String(index),
    扩展名: safeExtension,
  };

  let rendered = parsed.parts
    .map((part) => (part.type === 'token' ? tokenValues[part.value] ?? '' : part.value))
    .join('');

  if (!parsed.tokens.includes('扩展名')) {
    const base = rendered.replace(/[.\s]+$/g, '');
    rendered = base ? `${base}.${safeExtension}` : `${safeLabel}${index}.${safeExtension}`;
  }

  return sanitizeFilenamePart(rendered) || `${safeLabel}${index}.${safeExtension}`;
}

/** Standard materials first, then custom labels in their original order. */
export function groupMaterials(
  attachments: Attachment[],
  order: readonly string[] = MATERIAL_LABELS,
): MaterialGroup[] {
  const groups = new Map<string, Attachment[]>();
  for (const attachment of attachments) {
    if (attachment.kind !== 'material') continue;
    const label = attachment.label;
    const bucket = groups.get(label);
    if (bucket) bucket.push(attachment);
    else groups.set(label, [attachment]);
  }
  const rank = new Map<string, number>();
  order.forEach((label, index) => rank.set(label, index));
  return [...groups.entries()]
    .sort(([left], [right]) => {
      const leftRank = rank.get(left);
      const rightRank = rank.get(right);
      if (leftRank !== undefined && rightRank !== undefined) return leftRank - rightRank;
      if (leftRank !== undefined) return -1;
      if (rightRank !== undefined) return 1;
      return 0;
    })
    .map(([label, groupAttachments]) => ({
      label,
      attachments: groupAttachments,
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
 * in the active template's material order; sequence numbers are per material
 * label and follow entry order.
 */
export function listRecordFiles(
  record: ArchiveRecord,
  naming: NamingConfig = DEFAULT_NAMING_CONFIG,
): NamedFile[] {
  const values = namingValuesFromRecord(record);
  const entries: NamedFile[] = [];
  const invoices = getInvoices(record.attachments);
  invoices.forEach((attachment, index) => {
    entries.push({
      attachment,
      label: INVOICE_LABEL,
      index: index + 1,
      fileName: renderNamingFileName(
        naming.namingTemplate,
        values,
        INVOICE_LABEL,
        index + 1,
        fileExtension(attachment.fileName, attachment.mimeType),
      ),
    });
  });
  for (const group of groupMaterials(record.attachments, naming.materials)) {
    group.attachments.forEach((attachment, index) => {
      entries.push({
        attachment,
        label: group.label,
        index: index + 1,
        fileName: renderNamingFileName(
          naming.namingTemplate,
          values,
          group.label,
          index + 1,
          fileExtension(attachment.fileName, attachment.mimeType),
        ),
      });
    });
  }
  return entries;
}

export function validateRecord(
  record: ArchiveRecord,
  naming: NamingConfig = DEFAULT_NAMING_CONFIG,
): RecordIssue[] {
  const issues: RecordIssue[] = [];
  if (!record.campus.trim()) issues.push({ field: 'campus', message: '请填写院区' });
  if (!record.platform) issues.push({ field: 'platform', message: '请选择省平台或非省平台' });
  if (!record.company.trim()) issues.push({ field: 'company', message: '请填写公司名' });
  if (!record.product.trim()) issues.push({ field: 'product', message: '请填写商品名' });
  if (
    namingTemplateUsesToken(naming.namingTemplate, '发票类型') &&
    !record.invoiceType.trim()
  ) {
    issues.push({ field: 'invoiceType', message: '请选择发票类型' });
  }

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
  if (labels.has(INVOICE_LABEL)) {
    issues.push({ field: 'material', message: '“发票”只能作为发票添加' });
  }
  return issues;
}

export function isRecordReady(
  record: ArchiveRecord,
  naming: NamingConfig = DEFAULT_NAMING_CONFIG,
): boolean {
  return validateRecord(record, naming).length === 0;
}

export function isRecordEmpty(record: ArchiveRecord): boolean {
  return (
    record.campus.trim().length === 0 &&
    record.company.trim().length === 0 &&
    record.product.trim().length === 0 &&
    record.invoiceType.trim().length === 0 &&
    !record.platform &&
    record.attachments.length === 0
  );
}

export function fileNameLengthWarning(
  record: ArchiveRecord,
  naming: NamingConfig = DEFAULT_NAMING_CONFIG,
): string | null {
  const entries = listRecordFiles(record, naming);
  const tooLong = entries.find((entry) => utf8ByteLength(entry.fileName) > MAX_FILENAME_UTF8_BYTES);
  if (!tooLong) return null;
  return `文件名超过 ${MAX_FILENAME_UTF8_BYTES} 字节，请适当缩短字段或命名模板`;
}

export function countFiles(record: ArchiveRecord): number {
  return record.attachments.length;
}

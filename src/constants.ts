export const INVOICE_LABEL = '发票';

/** Tokens that may be used inside a custom naming template. */
export const NAMING_TOKENS = [
  '院区',
  '平台',
  '公司名',
  '商品名',
  '发票类型',
  '材料',
  '编号',
  '扩展名',
] as const;

export const DEFAULT_NAMING_TEMPLATE =
  '{院区}{平台}{公司名}{商品名}-{材料}{编号}.{扩展名}';

export const TEMPLATE_STORAGE_KEY = 'piaoxu-archive-template-v1';

export const TEMPLATE_LIMITS = {
  name: 40,
  namingTemplate: 240,
  materialName: 20,
  invoiceTypeName: 40,
} as const;

/** The standard auxiliary materials, in the order shown in the app. */
export const MATERIAL_LABELS = [
  '入库单',
  '出库单',
  '验收报告',
  '付款单',
  '结算单',
  '送货单',
  '合格证明',
  '报关单',
  '维保方案',
  '维修报告单',
  '报价单',
] as const;

export const RECORD_FIELD_MAX_LENGTH = {
  campus: 16,
  company: 24,
  product: 24,
} as const;

/**
 * Keeps generated names friendly to common file systems, including ext4's
 * 255-byte filename limit.
 */
export const MAX_FILENAME_UTF8_BYTES = 240;

export const SCAN_MAX_DIMENSION = 2200;
export const SCAN_PREVIEW_DIMENSION = 1100;

export const DB_NAME = 'piaoxu-file-organizer';
export const DB_STORE = 'records';

export type Platform = 'provincial' | 'non-provincial';

export type AttachmentKind = 'invoice' | 'material';

export interface Attachment {
  id: string;
  kind: AttachmentKind;
  /** Human-readable material label, e.g. 发票 / 入库单. */
  label: string;
  /** Current stored file name (a scan may change the extension to .jpg). */
  fileName: string;
  mimeType: string;
  size: number;
  blob: Blob;
  /** True when the image was enhanced or perspective-corrected by the scanner. */
  scanned?: boolean;
  width?: number;
  height?: number;
  addedAt: number;
}

export interface ArchiveRecord {
  id: string;
  campus: string;
  platform: Platform | '';
  company: string;
  product: string;
  invoiceType: string;
  attachments: Attachment[];
  createdAt: number;
  updatedAt: number;
}

export interface MaterialGroup {
  label: string;
  attachments: Attachment[];
}

export interface RecordIssue {
  field:
    | 'campus'
    | 'platform'
    | 'company'
    | 'product'
    | 'invoiceType'
    | 'invoice'
    | 'material';
  message: string;
}

export interface InvoiceTypeTemplate {
  name: string;
  defaultMaterials: string[];
}

export interface ArchiveTemplate {
  version: 1;
  name: string;
  namingTemplate: string;
  materials: string[];
  invoiceTypes: InvoiceTypeTemplate[];
}

export interface NamingConfig {
  namingTemplate: string;
  materials: string[];
}

export interface NewAttachmentInput {
  id?: string;
  fileName: string;
  mimeType: string;
  blob: Blob;
  scanned?: boolean;
  width?: number;
  height?: number;
}

export type SaveStatus = 'loading' | 'saving' | 'saved' | 'error' | 'unavailable';

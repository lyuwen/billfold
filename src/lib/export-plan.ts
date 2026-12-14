import { MAX_FILENAME_UTF8_BYTES } from '../constants';
import type { ArchiveRecord, NamingConfig } from '../types';
import {
  DEFAULT_NAMING_CONFIG,
  listRecordFiles,
  recordDisplayTitle,
  stripExtension,
  utf8ByteLength,
  validateRecord,
} from './naming';

export interface ExportPlanFile {
  recordId: string;
  recordTitle: string;
  attachmentId: string;
  label: string;
  index: number;
  fileName: string;
  blob: Blob;
}

export interface ExportPlanRecord {
  recordId: string;
  title: string;
  files: ExportPlanFile[];
}

export interface SkippedRecord {
  recordId: string;
  title: string;
  issues: string[];
}

export interface ExportPlan {
  files: ExportPlanFile[];
  records: ExportPlanRecord[];
  skipped: SkippedRecord[];
  renamedCount: number;
  warnings: string[];
}

function withUniqueSuffix(base: string, suffix: string): string {
  const stem = stripExtension(base);
  const dot = base.lastIndexOf('.');
  const extension = dot > 0 ? base.slice(dot) : '';
  return `${stem}${suffix}${extension}`;
}

/**
 * Builds the complete naming plan for a ZIP export.
 *
 * Rules:
 * - incomplete records are skipped (and reported);
 * - a record's invoice(s) come first, then auxiliary materials by category;
 * - each category restarts its numbering at 1, in entry order;
 * - identical output names get a numeric suffix instead of overwriting a file.
 */
export function buildExportPlan(
  records: ArchiveRecord[],
  naming: NamingConfig = DEFAULT_NAMING_CONFIG,
): ExportPlan {
  const ordered = [...records].sort((a, b) => a.createdAt - b.createdAt);
  const files: ExportPlanFile[] = [];
  const included: ExportPlanRecord[] = [];
  const skipped: SkippedRecord[] = [];
  const warnings: string[] = [];
  const usedNames = new Set<string>();
  let renamedCount = 0;

  for (const record of ordered) {
    const title = recordDisplayTitle(record);
    const validationIssues = validateRecord(record, naming).map((issue) => issue.message);
    if (validationIssues.length > 0) {
      skipped.push({ recordId: record.id, title, issues: validationIssues });
      continue;
    }

    const namedFiles = listRecordFiles(record, naming);
    const nameIssues: string[] = [];
    for (const entry of namedFiles) {
      if (utf8ByteLength(entry.fileName) > MAX_FILENAME_UTF8_BYTES) {
        nameIssues.push(`文件名过长：${entry.fileName}`);
      }
    }
    if (nameIssues.length > 0) {
      skipped.push({
        recordId: record.id,
        title,
        issues: [
          `文件名过长：超过 ${MAX_FILENAME_UTF8_BYTES} 字节，请调整命名模板或缩短字段`,
        ],
      });
      continue;
    }

    const recordFiles: ExportPlanFile[] = [];
    for (const entry of namedFiles) {
      let outputName = entry.fileName;
      const lowerName = outputName.toLocaleLowerCase();
      if (usedNames.has(lowerName)) {
        let counter = 2;
        do {
          outputName = withUniqueSuffix(entry.fileName, `(${counter})`);
          counter += 1;
        } while (usedNames.has(outputName.toLocaleLowerCase()));
        renamedCount += 1;
        warnings.push(`存在重名文件，已自动追加序号：${outputName}`);
      }
      usedNames.add(outputName.toLocaleLowerCase());
      const planned: ExportPlanFile = {
        recordId: record.id,
        recordTitle: title,
        attachmentId: entry.attachment.id,
        label: entry.label,
        index: entry.index,
        fileName: outputName,
        blob: entry.attachment.blob,
      };
      recordFiles.push(planned);
      files.push(planned);
    }

    included.push({ recordId: record.id, title, files: recordFiles });
  }

  return { files, records: included, skipped, renamedCount, warnings };
}

import {
  DEFAULT_NAMING_TEMPLATE,
  INVOICE_LABEL,
  MATERIAL_LABELS,
  TEMPLATE_LIMITS,
  TEMPLATE_STORAGE_KEY,
} from '../constants';
import type { ArchiveTemplate, InvoiceTypeTemplate } from '../types';
import {
  hasInvalidFilenameCharacters,
  parseNamingTemplate,
  sanitizeFilenamePart,
} from './naming';

export interface TemplateValidationResult {
  template: ArchiveTemplate | null;
  errors: string[];
}

export const DEFAULT_TEMPLATE: ArchiveTemplate = {
  version: 1,
  name: '默认模板',
  namingTemplate: DEFAULT_NAMING_TEMPLATE,
  materials: [...MATERIAL_LABELS],
  invoiceTypes: [
    {
      name: '通用',
      defaultMaterials: ['入库单', '验收报告', '送货单', '付款单', '结算单', '报价单'],
    },
    {
      name: '设备采购',
      defaultMaterials: [
        '入库单',
        '验收报告',
        '合格证明',
        '报关单',
        '维保方案',
        '维修报告单',
        '付款单',
        '报价单',
      ],
    },
    {
      name: '耗材采购',
      defaultMaterials: [
        '入库单',
        '出库单',
        '验收报告',
        '送货单',
        '合格证明',
        '付款单',
        '结算单',
        '报价单',
      ],
    },
    {
      name: '服务采购',
      defaultMaterials: ['验收报告', '付款单', '结算单', '报价单', '维保方案', '维修报告单'],
    },
  ],
};

export function cloneTemplate(template: ArchiveTemplate): ArchiveTemplate {
  return {
    version: 1,
    name: template.name,
    namingTemplate: template.namingTemplate,
    materials: [...template.materials],
    invoiceTypes: template.invoiceTypes.map((type) => ({
      name: type.name,
      defaultMaterials: [...type.defaultMaterials],
    })),
  };
}

export function validateMaterialLabel(label: string): string | null {
  const clean = label.trim();
  if (!clean) return '材料名称不能为空';
  if (clean.length > TEMPLATE_LIMITS.materialName) {
    return `材料名称不能超过 ${TEMPLATE_LIMITS.materialName} 个字`;
  }
  if (clean === INVOICE_LABEL) return '“发票”不能作为辅助材料类型';
  if (hasInvalidFilenameCharacters(clean)) {
    return '材料名称不能包含 / \\ : * ? " < > |';
  }
  return null;
}

function unavailableLabel(name: string, fallback: string): string {
  return name || fallback;
}

/**
 * Validates an uploaded/stored JSON value and returns a canonical template.
 * Unknown extra keys are ignored so template files can carry their own notes.
 */
export function normalizeArchiveTemplate(raw: unknown): TemplateValidationResult {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { template: null, errors: ['模板必须是一个 JSON 对象'] };
  }
  const data = raw as Record<string, unknown>;

  if (data.version !== undefined && data.version !== 1) {
    errors.push('只支持 version: 1 的模板');
  }

  let name = '自定义模板';
  if (data.name !== undefined) {
    if (typeof data.name !== 'string') {
      errors.push('模板名称必须是文本');
    } else {
      const cleanName = data.name.trim();
      if (cleanName.length > TEMPLATE_LIMITS.name) {
        errors.push(`模板名称不能超过 ${TEMPLATE_LIMITS.name} 个字`);
      }
      if (cleanName) name = cleanName;
    }
  }

  let namingTemplate = DEFAULT_NAMING_TEMPLATE;
  if (data.namingTemplate !== undefined) {
    if (typeof data.namingTemplate !== 'string') {
      errors.push('命名模板必须是文本');
    } else {
      if (data.namingTemplate.length > TEMPLATE_LIMITS.namingTemplate) {
        errors.push(`命名模板不能超过 ${TEMPLATE_LIMITS.namingTemplate} 个字符`);
      }
      const namingErrors = parseNamingTemplate(data.namingTemplate).errors;
      for (const error of namingErrors) errors.push(`命名模板：${error}`);
      namingTemplate = data.namingTemplate;
    }
  }

  const parsedTypes: InvoiceTypeTemplate[] = [];
  if (!Array.isArray(data.invoiceTypes) || data.invoiceTypes.length === 0) {
    errors.push('invoiceTypes 至少需要一个发票类型');
  } else {
    const seenNames = new Set<string>();
    data.invoiceTypes.forEach((rawType, index) => {
      const position = index + 1;
      if (!rawType || typeof rawType !== 'object' || Array.isArray(rawType)) {
        errors.push(`第 ${position} 个发票类型格式不正确`);
        return;
      }
      const type = rawType as Record<string, unknown>;
      let typeName = '';
      if (typeof type.name !== 'string' || !type.name.trim()) {
        errors.push(`第 ${position} 个发票类型缺少名称`);
      } else {
        typeName = type.name.trim();
        if (typeName.length > TEMPLATE_LIMITS.invoiceTypeName) {
          errors.push(`发票类型名称不能超过 ${TEMPLATE_LIMITS.invoiceTypeName} 个字`);
        }
        if (seenNames.has(typeName)) {
          errors.push(`发票类型重复：${typeName}`);
        }
        seenNames.add(typeName);
      }

      const defaults: string[] = [];
      if (type.defaultMaterials !== undefined) {
        if (!Array.isArray(type.defaultMaterials)) {
          errors.push(
            `发票类型「${unavailableLabel(typeName, `第${position}个`)}」的 defaultMaterials 必须是数组`,
          );
        } else {
          for (const rawMaterial of type.defaultMaterials) {
            if (typeof rawMaterial !== 'string' || !rawMaterial.trim()) {
              errors.push(
                `发票类型「${unavailableLabel(typeName, `第${position}个`)}」包含无效的默认材料`,
              );
              continue;
            }
            const label = rawMaterial.trim();
            const labelError = validateMaterialLabel(label);
            if (labelError) {
              errors.push(`默认材料「${label}」：${labelError}`);
              continue;
            }
            if (!defaults.includes(label)) defaults.push(label);
          }
        }
      }

      if (typeName) {
        parsedTypes.push({ name: typeName, defaultMaterials: defaults });
      }
    });
  }

  let materials: string[] = [];
  if (data.materials === undefined) {
    const derived = new Set<string>(MATERIAL_LABELS);
    for (const type of parsedTypes) {
      for (const label of type.defaultMaterials) derived.add(label);
    }
    materials = [...derived];
  } else if (!Array.isArray(data.materials)) {
    errors.push('materials 必须是数组');
  } else {
    const seen = new Set<string>();
    for (const rawMaterial of data.materials) {
      if (typeof rawMaterial !== 'string' || !rawMaterial.trim()) {
        errors.push('材料类型名称不能为空');
        continue;
      }
      const label = rawMaterial.trim();
      const labelError = validateMaterialLabel(label);
      if (labelError) {
        errors.push(`材料类型「${label}」：${labelError}`);
        continue;
      }
      if (seen.has(label)) {
        errors.push(`材料类型重复：${label}`);
        continue;
      }
      seen.add(label);
      materials.push(label);
    }
    if (materials.length === 0) {
      errors.push('至少保留一个材料类型');
    }
  }

  for (const type of parsedTypes) {
    for (const label of type.defaultMaterials) {
      if (!materials.includes(label)) {
        errors.push(`发票类型「${type.name}」的默认材料「${label}」不在 materials 列表中`);
      }
    }
  }

  if (errors.length > 0) {
    return { template: null, errors: [...new Set(errors)] };
  }

  return {
    template: {
      version: 1,
      name,
      namingTemplate,
      materials,
      invoiceTypes: parsedTypes,
    },
    errors: [],
  };
}

export function serializeTemplate(template: ArchiveTemplate): string {
  return `${JSON.stringify(template, null, 2)}\n`;
}

export function loadStoredTemplate(): ArchiveTemplate {
  if (typeof window === 'undefined') return cloneTemplate(DEFAULT_TEMPLATE);
  try {
    const raw = window.localStorage.getItem(TEMPLATE_STORAGE_KEY);
    if (!raw) return cloneTemplate(DEFAULT_TEMPLATE);
    const result = normalizeArchiveTemplate(JSON.parse(raw));
    return result.template ? cloneTemplate(result.template) : cloneTemplate(DEFAULT_TEMPLATE);
  } catch {
    return cloneTemplate(DEFAULT_TEMPLATE);
  }
}

export function saveStoredTemplate(template: ArchiveTemplate): void {
  window.localStorage.setItem(TEMPLATE_STORAGE_KEY, serializeTemplate(template));
}

export function templateFileStem(templateName: string): string {
  return sanitizeFilenamePart(templateName) || '归档模板';
}

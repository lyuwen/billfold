import {
  ArrowDownToLine,
  ArrowUpFromLine,
  BadgeCheck,
  Calculator,
  ClipboardCheck,
  CreditCard,
  FileText,
  Hammer,
  Receipt,
  Ship,
  Truck,
  Wrench,
} from 'lucide-react';
import { INVOICE_LABEL } from '../constants';

const ICONS: Record<string, typeof FileText> = {
  [INVOICE_LABEL]: Receipt,
  入库单: ArrowDownToLine,
  出库单: ArrowUpFromLine,
  验收报告: ClipboardCheck,
  付款单: CreditCard,
  结算单: Calculator,
  送货单: Truck,
  合格证明: BadgeCheck,
  报关单: Ship,
  维保方案: Wrench,
  维修报告单: Hammer,
  报价单: FileText,
};

interface CategoryIconProps {
  label: string;
  size?: number;
  className?: string;
  strokeWidth?: number;
}

export function CategoryIcon({ label, size = 18, className, strokeWidth }: CategoryIconProps) {
  const Icon = ICONS[label] ?? FileText;
  return <Icon size={size} className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
}

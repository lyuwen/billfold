import {
  ArrowRight,
  Camera,
  Check,
  FileText,
  FolderArchive,
  Layers,
  Plus,
  Receipt,
  ScanLine,
  ShieldCheck,
} from 'lucide-react';
import type { ArchiveRecord } from '../types';
import { FileThumbnail } from './FileThumbnail';
import {
  countFiles,
  groupMaterials,
  isRecordReady,
  platformName,
  recordDisplayTitle,
  validateRecord,
} from '../lib/naming';
import { INVOICE_LABEL } from '../constants';
import { formatDateTime } from '../lib/files';
import { getInvoice } from '../lib/naming';

interface RecordListProps {
  records: ArchiveRecord[];
  onNew: () => void;
  onExport: () => void;
}

function HeroArt() {
  return (
    <div className="hero-art" aria-hidden="true">
      <div className="hero-art-halo" />
      <div className="hero-sheet hero-sheet--back">
        <span className="sheet-label">入库单</span>
        <div className="sheet-lines">
          <i />
          <i />
          <i />
        </div>
        <b className="sheet-index">1</b>
      </div>
      <div className="hero-sheet hero-sheet--mid">
        <span className="sheet-label">验收报告</span>
        <div className="sheet-lines">
          <i />
          <i />
          <i />
          <i />
        </div>
        <b className="sheet-index">1</b>
      </div>
      <div className="hero-invoice">
        <div className="invoice-head">
          <span className="invoice-kicker">电子发票</span>
          <span className="invoice-seal">票序</span>
        </div>
        <div className="invoice-amount">¥ 128,600.00</div>
        <div className="invoice-table">
          <div>
            <span>项目</span>
            <span>金额</span>
          </div>
          <div>
            <span>医疗设备</span>
            <span>108,200</span>
          </div>
          <div>
            <span>配套服务</span>
            <span>20,400</span>
          </div>
        </div>
        <div className="invoice-footer">
          <span>开票日期 2026.12.14</span>
          <span className="invoice-stamp">已整理</span>
        </div>
        <div className="scan-corner scan-corner--tl" />
        <div className="scan-corner scan-corner--tr" />
        <div className="scan-corner scan-corner--bl" />
        <div className="scan-corner scan-corner--br" />
      </div>
      <div className="hero-chip hero-chip--a">
        <Camera size={15} />
        拍照即扫描
      </div>
      <div className="hero-chip hero-chip--b">
        <Layers size={15} />
        自动编号
      </div>
      <div className="hero-chip hero-chip--c">
        <FolderArchive size={15} />
        一键打包
      </div>
    </div>
  );
}

function StepsSection() {
  const steps = [
    {
      icon: FileText,
      title: '填好四个字段',
      text: '院区、平台类型、公司名、商品名，组成每个文件名的前半段。',
    },
    {
      icon: ScanLine,
      title: '拍下发票和材料',
      text: '手机直接调用相机，可选边角矫正与清晰增强；同类材料多份时自动编号。',
    },
    {
      icon: FolderArchive,
      title: '一键导出压缩包',
      text: '所有文件按统一规则命名，打包下载，不用再逐个重命名。',
    },
  ];
  return (
    <section className="steps-section" id="how-it-works">
      <div className="section-intro">
        <p className="eyebrow">只需三步</p>
        <h2>从一沓纸，到一套文件。</h2>
      </div>
      <div className="steps-grid">
        {steps.map((step, index) => {
          const Icon = step.icon;
          return (
            <article className="step-card" key={step.title}>
              <div className="step-card-top">
                <span className="step-number">0{index + 1}</span>
                <span className="step-icon">
                  <Icon size={19} aria-hidden="true" />
                </span>
              </div>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function NamingRulePanel({ compact = false }: { compact?: boolean }) {
  return (
    <section className={`rule-panel ${compact ? 'rule-panel--compact' : ''}`}>
      <div className="rule-copy">
        <p className="eyebrow">命名规则</p>
        <h2>每个文件，都长这样。</h2>
        <p>
          这些字段会依次拼在一起；实际文件名里没有方括号，字段之间也不额外加空格。发票和辅助材料使用同一套前缀，材料名后紧跟编号。
        </p>
        <div className="rule-formula" aria-label="文件名规则：院区、平台类型、公司名、商品名，短横线，材料名和编号，然后扩展名">
          <span className="rule-token rule-token--place">院区</span>
          <span className="rule-token rule-token--place">省平台 / 非省平台</span>
          <span className="rule-token rule-token--place">公司名</span>
          <span className="rule-token rule-token--place">商品名</span>
          <span className="rule-dash">-</span>
          <span className="rule-token rule-token--material">材料</span>
          <span className="rule-token rule-token--number">编号</span>
          <span className="rule-extension">.xxx</span>
        </div>
        <div className="rule-example">
          <span>示例</span>
          <code>东院区非省平台康明医疗彩超-入库单1.jpg</code>
        </div>
      </div>
      <ul className="rule-points">
        <li>
          <span className="rule-bullet">
            <Check size={14} aria-hidden="true" />
          </span>
          <div>
            <strong>一张发票，一条归档</strong>
            <p>每条归档只保留一张发票，发票在压缩包里命名为「发票1」。</p>
          </div>
        </li>
        <li>
          <span className="rule-bullet">
            <Check size={14} aria-hidden="true" />
          </span>
          <div>
            <strong>材料按录入顺序编号</strong>
            <p>同一种材料有多份时，从 1 开始依次编号；可在材料预览里调整顺序。</p>
          </div>
        </li>
        <li>
          <span className="rule-bullet">
            <Check size={14} aria-hidden="true" />
          </span>
          <div>
            <strong>重名也不会互相覆盖</strong>
            <p>如果两条归档生成同名文件，压缩包会自动给后一个追加 (2) 等序号。</p>
          </div>
        </li>
      </ul>
    </section>
  );
}

function RecordCard({ record }: { record: ArchiveRecord }) {
  const invoice = getInvoice(record.attachments);
  const ready = isRecordReady(record);
  const groups = groupMaterials(record.attachments);
  const materialCount = record.attachments.filter((item) => item.kind === 'material').length;
  const visibleGroups = groups.slice(0, 4);
  const hiddenGroups = groups.length - visibleGroups.length;
  const subtitle = [record.campus.trim(), platformName(record.platform)].filter(Boolean).join(' · ');

  return (
    <a
      className={`record-card ${ready ? '' : 'record-card--draft'}`}
      href={`#/record/${encodeURIComponent(record.id)}`}
    >
      <div className="record-cover">
        <div className="record-cover-paper" />
        {invoice ? (
          <FileThumbnail attachment={invoice} fit="contain" />
        ) : (
          <span className="record-cover-empty">
            <Receipt size={30} aria-hidden="true" />
            <small>待添加发票</small>
          </span>
        )}
        {invoice && <span className="record-cover-label">发票</span>}
      </div>
      <div className="record-main">
        <div className="record-badges">
          {subtitle && <span className="badge badge--soft">{subtitle}</span>}
          <span className={`badge ${ready ? 'badge--ready' : 'badge--draft'}`}>
            {ready ? '可导出' : '待完善'}
          </span>
        </div>
        <h3 className="record-title">{recordDisplayTitle(record)}</h3>
        <div className="record-materials">
          <span className="material-summary material-summary--invoice">
            {INVOICE_LABEL} {invoice ? 1 : 0}
          </span>
          {visibleGroups.map((group) => (
            <span className="material-summary" key={group.label}>
              {group.label} {group.attachments.length}
            </span>
          ))}
          {hiddenGroups > 0 && <span className="material-summary">+{hiddenGroups}</span>}
          {materialCount === 0 && <span className="material-summary material-summary--empty">暂无辅助材料</span>}
        </div>
        {!ready && (
          <p className="record-issue-hint">
            {validateRecord(record)
              .slice(0, 2)
              .map((issue) => issue.message)
              .join(' · ')}
          </p>
        )}
        <div className="record-footer">
          <span>
            {countFiles(record)} 份文件 · 更新于 {formatDateTime(record.updatedAt)}
          </span>
          <span className="record-open">
            继续整理 <ArrowRight size={15} aria-hidden="true" />
          </span>
        </div>
      </div>
    </a>
  );
}

export function RecordList({ records, onNew, onExport }: RecordListProps) {
  const isEmpty = records.length === 0;
  const totalFiles = records.reduce((total, record) => total + countFiles(record), 0);
  const incomplete = records.filter((record) => !isRecordReady(record)).length;
  const totalMaterials = records.reduce(
    (total, record) => total + record.attachments.filter((item) => item.kind === 'material').length,
    0,
  );
  const invoiceCount = records.filter((record) => getInvoice(record.attachments)).length;

  return (
    <div className="page page--list">
      {isEmpty ? (
        <>
          <section className="hero">
            <div className="hero-copy">
              <p className="eyebrow">
                <span className="eyebrow-mark" />
                电子票据归档 · 本机保存
              </p>
              <h1>
                把一沓材料，
                <br />
                <em>整理成一套文件。</em>
              </h1>
              <p className="hero-lead">
                一张发票为一条归档。拍照或导入辅助材料，按录入顺序自动编号，最后把全部文件命名好、打包成一个压缩包。
              </p>
              <div className="hero-actions">
                <button type="button" className="btn btn-primary btn-large" onClick={onNew}>
                  <Camera size={19} aria-hidden="true" />
                  新建第一条归档
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-large"
                  onClick={() => document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' })}
                >
                  看看怎么用
                </button>
              </div>
              <div className="hero-notes">
                <span>
                  <ScanLine size={15} aria-hidden="true" />
                  手机拍照即扫描
                </span>
                <span>
                  <ShieldCheck size={15} aria-hidden="true" />
                  文件只留在本机
                </span>
                <span>
                  <Layers size={15} aria-hidden="true" />
                  多份自动编号
                </span>
              </div>
            </div>
            <HeroArt />
          </section>
          <StepsSection />
          <NamingRulePanel />
        </>
      ) : (
        <>
          <section className="workspace-head">
            <div className="workspace-head-copy">
              <p className="eyebrow">
                <span className="eyebrow-mark" />
                归档工作台
              </p>
              <h1>我的归档</h1>
              <p>
                共 {records.length} 条归档、{totalFiles} 份文件。
                {incomplete > 0 ? `还有 ${incomplete} 条待完善。` : '全部准备就绪，可以导出。'}
              </p>
            </div>
            <div className="workspace-head-actions">
              <button type="button" className="btn btn-secondary btn-large" onClick={onExport}>
                <FolderArchive size={18} aria-hidden="true" />
                导出压缩包
              </button>
              <button type="button" className="btn btn-primary btn-large" onClick={onNew}>
                <Plus size={19} aria-hidden="true" />
                新建归档
              </button>
            </div>
          </section>
          <div className="workspace-stats" aria-label="归档概览">
            <div className="stat-card">
              <span>归档</span>
              <strong>{records.length}</strong>
              <small>条</small>
            </div>
            <div className="stat-card">
              <span>辅助材料</span>
              <strong>{totalMaterials}</strong>
              <small>份</small>
            </div>
            <div className="stat-card">
              <span>可导出</span>
              <strong>{records.length - incomplete}</strong>
              <small>条</small>
            </div>
            <div className="stat-card stat-card--stamp">
              <span>已附发票</span>
              <strong>{invoiceCount}</strong>
              <small>张</small>
            </div>
          </div>
          <section className="records-section" aria-label="归档列表">
            <div className="records-grid">
              {records.map((record) => (
                <RecordCard key={record.id} record={record} />
              ))}
            </div>
          </section>
          <NamingRulePanel compact />
        </>
      )}
      <footer className="app-footer">
        <span>
          <ShieldCheck size={15} aria-hidden="true" />
          文件只保存在这台设备的浏览器里，不会上传服务器。
        </span>
        <span className="app-footer-sep">·</span>
        <span>票序 · 票据材料归档</span>
      </footer>
    </div>
  );
}

export { NamingRulePanel };

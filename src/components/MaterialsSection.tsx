import { useId } from 'react';
import { Eye, FilePlus2, Plus } from 'lucide-react';
import type { Attachment, MaterialGroup } from '../types';
import { FileThumbnail } from './FileThumbnail';
import { CategoryIcon } from './CategoryIcon';
import { isPdfAttachment } from '../lib/files';

interface MaterialsSectionProps {
  groups: MaterialGroup[];
  availableLabels: string[];
  onAddLabel: (label: string) => void;
  onAddCustom: () => void;
  onAddMore: (label: string) => void;
  onPreview: (attachment: Attachment) => void;
}

export function MaterialsSection({
  groups,
  availableLabels,
  onAddLabel,
  onAddCustom,
  onAddMore,
  onPreview,
}: MaterialsSectionProps) {
  const titleId = `${useId().replace(/:/g, '')}-materials-title`;
  const hasGroups = groups.length > 0;

  return (
    <section className="panel editor-panel" aria-labelledby={titleId}>
      <header className="panel-head">
        <div>
          <p className="panel-kicker">03 · 辅助材料</p>
          <h2 id={titleId}>把配套材料收进来</h2>
        </div>
        <span className="panel-count">可多份 · 自动编号</span>
      </header>

      {hasGroups && (
        <div className="material-groups">
          {groups.map((group) => (
            <section className="material-group" key={group.label}>
              <header className="material-group-head">
                <div className="material-group-title">
                  <span className="material-group-icon">
                    <CategoryIcon label={group.label} size={18} />
                  </span>
                  <h3>{group.label}</h3>
                  <span className="material-group-count">{group.attachments.length} 份</span>
                </div>
                <button
                  type="button"
                  className="chip-button"
                  onClick={() => onAddMore(group.label)}
                >
                  <Plus size={15} aria-hidden="true" />
                  继续添加
                </button>
              </header>
              <div className="material-grid">
                {group.attachments.map((attachment, index) => (
                  <button
                    type="button"
                    className="material-tile"
                    key={attachment.id}
                    onClick={() => onPreview(attachment)}
                    aria-label={`查看${group.label}第 ${index + 1} 份`}
                  >
                    <FileThumbnail attachment={attachment} fit="contain" />
                    <span className="material-tile-index">{index + 1}</span>
                    {isPdfAttachment(attachment) && <span className="material-tile-type">PDF</span>}
                    <span className="material-tile-view" aria-hidden="true">
                      <Eye size={15} />
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ))}
          <p className="mini-note material-note">点按缩略图，可查看、调整顺序或删除这一份材料。</p>
        </div>
      )}

      <div className={`material-add ${hasGroups ? 'material-add--after-groups' : ''}`}>
        <div className="material-add-head">
          <h3>{hasGroups ? '继续添加其他材料' : '需要添加哪些材料？'}</h3>
          <p>点选材料类型后，再选择拍照或导入文件。</p>
        </div>
        <div className="material-chips">
          {availableLabels.map((label) => (
            <button
              type="button"
              className="material-chip"
              key={label}
              onClick={() => onAddLabel(label)}
            >
              <CategoryIcon label={label} size={16} />
              <span>{label}</span>
              <Plus size={14} className="material-chip-plus" aria-hidden="true" />
            </button>
          ))}
          <button type="button" className="material-chip material-chip--custom" onClick={onAddCustom}>
            <FilePlus2 size={16} aria-hidden="true" />
            <span>自定义材料</span>
          </button>
        </div>
      </div>
    </section>
  );
}

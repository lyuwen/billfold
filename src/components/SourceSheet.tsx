import { Camera, ChevronRight, FileUp, Images } from 'lucide-react';
import { Modal } from './Modal';

interface SourceSheetProps {
  label: string;
  kind: 'invoice' | 'material';
  onCamera: () => void;
  onImport: () => void;
  onClose: () => void;
}

export function SourceSheet({ label, kind, onCamera, onImport, onClose }: SourceSheetProps) {
  const title = kind === 'invoice' ? `更换${label}` : `添加到「${label}」`;
  return (
    <Modal
      onClose={onClose}
      title={title}
      description={
        kind === 'material'
          ? '同一种材料可以添加多份，编号会按录入顺序自动递增。'
          : '拍照后可以裁剪、增强，也可以直接导入已有文件。'
      }
      variant="sheet"
    >
      <div className="source-options">
        <button type="button" className="source-option source-option--camera" onClick={onCamera}>
          <span className="source-option-icon">
            <Camera size={22} aria-hidden="true" />
          </span>
          <span className="source-option-copy">
            <strong>拍照扫描</strong>
            <small>手机直接调用相机，拍完可裁剪边角、增强清晰度</small>
          </span>
          <ChevronRight size={19} aria-hidden="true" />
        </button>
        <button type="button" className="source-option" onClick={onImport}>
          <span className="source-option-icon source-option-icon--soft">
            <Images size={22} aria-hidden="true" />
          </span>
          <span className="source-option-copy">
            <strong>添加已有文件</strong>
            <small>从相册或文件中选择，图片可多选，也支持 PDF</small>
          </span>
          <ChevronRight size={19} aria-hidden="true" />
        </button>
      </div>
      <div className="source-hint">
        <FileUp size={15} aria-hidden="true" />
        选中的图片会进入扫描处理；PDF 会直接加入。
      </div>
    </Modal>
  );
}

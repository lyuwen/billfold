import {
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import {
  Check,
  Crop,
  LoaderCircle,
  RotateCw,
  SkipForward,
  TriangleAlert,
  X,
} from 'lucide-react';
import type { NewAttachmentInput } from '../types';
import { Modal } from './Modal';
import {
  FULL_QUAD,
  SCAN_FILTERS,
  SCAN_FINAL_OPTIONS,
  SCAN_PREVIEW_OPTIONS,
  decodeImageFile,
  isFullQuadNormalized,
  moveQuadCorner,
  renderScan,
  type DecodedImage,
  type Quad,
  type RenderScanResult,
  type Rotation,
  type ScanFilter,
  type ScanSettings,
} from '../lib/scan';
import { stripExtension } from '../lib/naming';
import { formatBytes } from '../lib/files';

interface ScanDialogProps {
  files: File[];
  label: string;
  onAccept: (input: NewAttachmentInput) => void;
  onClose: () => void;
}

const CORNER_NAMES = ['左上角', '右上角', '右下角', '左下角'];

function quadPoints(quad: Quad): string {
  return quad.map((point) => `${point.x * 100},${point.y * 100}`).join(' ');
}

function lerpPoint(a: { x: number; y: number }, b: { x: number; y: number }, t: number) {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

interface CropOverlayProps {
  frameRef: RefObject<HTMLDivElement | null>;
  quad: Quad;
  onChange: (updater: (previous: Quad) => Quad) => void;
}

function CropOverlay({ frameRef, quad, onChange }: CropOverlayProps) {
  const [activeCorner, setActiveCorner] = useState<number | null>(null);
  const dragCornerRef = useRef<number | null>(null);
  const maskId = `crop-mask-${useId().replace(/:/g, '')}`;
  const [topLeft, topRight, bottomRight, bottomLeft] = quad;

  const thirds = [
    [lerpPoint(topLeft, topRight, 1 / 3), lerpPoint(bottomLeft, bottomRight, 1 / 3)],
    [lerpPoint(topLeft, topRight, 2 / 3), lerpPoint(bottomLeft, bottomRight, 2 / 3)],
    [lerpPoint(topLeft, bottomLeft, 1 / 3), lerpPoint(topRight, bottomRight, 1 / 3)],
    [lerpPoint(topLeft, bottomLeft, 2 / 3), lerpPoint(topRight, bottomRight, 2 / 3)],
  ];

  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>, index: number) => {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragCornerRef.current = index;
    setActiveCorner(index);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>, index: number) => {
    if (dragCornerRef.current !== index) return;
    const frame = frameRef.current;
    if (!frame) return;
    const rect = frame.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    onChange((previous) => moveQuadCorner(previous, index, x, y));
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragCornerRef.current = null;
    setActiveCorner(null);
  };

  return (
    <div className="crop-overlay">
      <svg
        className="crop-overlay-mask"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <mask id={maskId}>
            <rect width="100" height="100" fill="white" />
            <polygon points={quadPoints(quad)} fill="black" />
          </mask>
        </defs>
        <rect width="100" height="100" fill="rgba(5, 14, 12, 0.62)" mask={`url(#${maskId})`} />
        <polygon
          points={quadPoints(quad)}
          fill="none"
          stroke="#f4cb72"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
        {thirds.map(([start, end], index) => (
          <line
            key={index}
            x1={start.x * 100}
            y1={start.y * 100}
            x2={end.x * 100}
            y2={end.y * 100}
            stroke="rgba(255, 255, 255, 0.38)"
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      {quad.map((point, index) => (
        <button
          key={index}
          type="button"
          className={`crop-handle ${activeCorner === index ? 'crop-handle--active' : ''}`}
          style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%` }}
          aria-label={`拖动${CORNER_NAMES[index]}边角`}
          onPointerDown={(event) => handlePointerDown(event, index)}
          onPointerMove={(event) => handlePointerMove(event, index)}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <span />
        </button>
      ))}
    </div>
  );
}

export function ScanDialog({ files, label, onAccept, onClose }: ScanDialogProps) {
  const [index, setIndex] = useState(0);
  const [filter, setFilter] = useState<ScanFilter>('enhance');
  const [rotation, setRotation] = useState<Rotation>(0);
  const [quad, setQuad] = useState<Quad>(FULL_QUAD);
  const [cropApplied, setCropApplied] = useState(false);
  const [cropEditing, setCropEditing] = useState(false);
  const [quadSnapshot, setQuadSnapshot] = useState<Quad | null>(null);
  const [decoded, setDecoded] = useState<DecodedImage | null>(null);
  const [decodeBusy, setDecodeBusy] = useState(true);
  const [decodeError, setDecodeError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewBusy, setPreviewBusy] = useState(true);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const frameRef = useRef<HTMLDivElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const previewSeqRef = useRef(0);
  const currentFile = files[index];
  const activeFilter = SCAN_FILTERS.find((option) => option.value === filter) ?? SCAN_FILTERS[0];
  const cropIsActive = cropApplied && !isFullQuadNormalized(quad);
  const transformed = filter !== 'original' || rotation !== 0 || cropIsActive;
  const fatalImageError = Boolean(decodeError) || (Boolean(previewError) && !previewUrl);
  const appliedQuadKey =
    !cropEditing && cropApplied
      ? quad.map((point) => `${point.x.toFixed(4)},${point.y.toFixed(4)}`).join(';')
      : '';

  const clearPreview = () => {
    previewSeqRef.current += 1;
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = null;
    setPreviewUrl(null);
  };

  useEffect(
    () => () => {
      previewSeqRef.current += 1;
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    let local: DecodedImage | null = null;
    setDecoded(null);
    setDecodeError(null);
    setDecodeBusy(true);
    setPreviewError(null);
    setPreviewBusy(true);
    setSaveError(null);

    decodeImageFile(currentFile)
      .then((result) => {
        if (cancelled) {
          result.dispose();
          return;
        }
        local = result;
        setDecoded(result);
        setDecodeBusy(false);
      })
      .catch(() => {
        if (!cancelled) {
          setDecodeError('无法读取这张图片，可能是浏览器暂不支持的格式。');
          setDecodeBusy(false);
          setPreviewBusy(false);
        }
      });

    return () => {
      cancelled = true;
      if (local) local.dispose();
    };
  }, [currentFile]);

  useEffect(() => {
    if (!decoded) return;
    let cancelled = false;
    const sequence = previewSeqRef.current + 1;
    previewSeqRef.current = sequence;
    setPreviewBusy(true);
    setPreviewError(null);
    const settings: ScanSettings = cropEditing
      ? { rotation, quad: FULL_QUAD, crop: false, filter }
      : { rotation, quad, crop: cropIsActive, filter };

    renderScan(decoded, settings, SCAN_PREVIEW_OPTIONS)
      .then((result) => {
        if (cancelled || sequence !== previewSeqRef.current) return;
        const nextUrl = URL.createObjectURL(result.blob);
        const previous = previewUrlRef.current;
        previewUrlRef.current = nextUrl;
        setPreviewUrl(nextUrl);
        setPreviewBusy(false);
        if (previous) URL.revokeObjectURL(previous);
      })
      .catch(() => {
        if (cancelled) return;
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
        setPreviewUrl(null);
        setPreviewError('生成预览时出了点问题，可以直接保留原图或换一张照片。');
        setPreviewBusy(false);
      });

    return () => {
      cancelled = true;
    };
    // `appliedQuadKey` changes only when applied corners change; drag updates
    // while editing do not need a fresh preview.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decoded, filter, rotation, cropEditing, cropApplied, appliedQuadKey]);

  const advance = () => {
    if (index >= files.length - 1) {
      onClose();
      return;
    }
    clearPreview();
    setDecoded(null);
    setDecodeBusy(true);
    setDecodeError(null);
    setPreviewError(null);
    setPreviewBusy(true);
    setSaveError(null);
    setRotation(0);
    setQuad(FULL_QUAD);
    setCropApplied(false);
    setCropEditing(false);
    setQuadSnapshot(null);
    setIndex((current) => current + 1);
  };

  const acceptOriginal = () => {
    if (saveBusy) return;
    onAccept({
      fileName: currentFile.name || '图片',
      mimeType: currentFile.type || 'application/octet-stream',
      blob: currentFile,
      scanned: false,
    });
    advance();
  };

  const handleSkip = () => {
    if (saveBusy) return;
    advance();
  };

  const handleSave = async () => {
    if (!decoded || saveBusy || previewBusy || decodeBusy || fatalImageError) return;
    setSaveBusy(true);
    setSaveError(null);
    try {
      if (transformed) {
        const result: RenderScanResult = await renderScan(
          decoded,
          {
            rotation,
            quad,
            crop: cropIsActive,
            filter,
          },
          SCAN_FINAL_OPTIONS,
        );
        const baseName = stripExtension(currentFile.name).trim() || '扫描件';
        onAccept({
          fileName: `${baseName}.jpg`,
          mimeType: 'image/jpeg',
          blob: result.blob,
          scanned: true,
          width: result.width,
          height: result.height,
        });
      } else {
        onAccept({
          fileName: currentFile.name || '图片',
          mimeType: currentFile.type || 'application/octet-stream',
          blob: currentFile,
          scanned: false,
        });
      }
      setSaveBusy(false);
      advance();
    } catch {
      setSaveBusy(false);
      setSaveError('保存扫描件时出了点问题，请重试或改用原图。');
    }
  };

  const rotate = () => {
    if (saveBusy) return;
    setRotation((current) => ((current + 90) % 360) as Rotation);
    setQuad(FULL_QUAD);
    setCropApplied(false);
    setQuadSnapshot(null);
  };

  const startCropEditing = () => {
    if (previewBusy || saveBusy || decodeBusy) return;
    setQuadSnapshot(quad);
    setCropEditing(true);
  };

  const cancelCropEditing = () => {
    if (quadSnapshot) setQuad(quadSnapshot);
    setQuadSnapshot(null);
    setCropEditing(false);
  };

  const applyCropEditing = () => {
    setCropApplied(!isFullQuadNormalized(quad));
    setQuadSnapshot(null);
    setCropEditing(false);
  };

  const requestClose = () => {
    if (saveBusy) return;
    onClose();
  };

  const handleFilterKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const direction = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
    const currentIndex = SCAN_FILTERS.findIndex((option) => option.value === filter);
    const nextIndex = (currentIndex + direction + SCAN_FILTERS.length) % SCAN_FILTERS.length;
    setFilter(SCAN_FILTERS[nextIndex].value);
    event.currentTarget
      .querySelectorAll<HTMLButtonElement>('.scan-filter')
      [nextIndex]?.focus();
  };

  return (
    <Modal
      onClose={requestClose}
      variant="fullscreen"
      bare
      className="scan-modal"
      ariaLabel="扫描处理"
      closeOnBackdrop={false}
      closeOnEscape={!saveBusy}
    >
      <div className="scan-shell">
        <header className="scan-header">
          <button
            type="button"
            className="scan-close"
            onClick={requestClose}
            disabled={saveBusy}
            aria-label="关闭扫描处理"
          >
            <X size={20} />
          </button>
          <div className="scan-heading">
            <span className="scan-kicker">扫描处理</span>
            <div className="scan-title-row">
              <h2>{label}</h2>
              <span className="scan-progress">
                {index + 1} / {files.length}
              </span>
            </div>
          </div>
          <span className="scan-header-space" aria-hidden="true" />
        </header>

        <div className="scan-filebar">
          <span className="scan-file-name" title={currentFile.name}>
            {currentFile.name || '未命名图片'}
          </span>
          <span className="scan-file-size">{formatBytes(currentFile.size)}</span>
        </div>

        <div className="scan-stage">
          {fatalImageError ? (
            <div className="scan-fallback">
              <span className="scan-fallback-icon">
                <TriangleAlert size={28} aria-hidden="true" />
              </span>
              <h3>{decodeError ? '这张图片暂时读不出来' : '处理预览时出了点问题'}</h3>
              <p>{decodeError || previewError}</p>
              <p className="scan-fallback-note">你可以保留未处理的原文件继续，或跳过这张换一张照片。</p>
            </div>
          ) : (
            <>
              <div className={`scan-frame ${cropEditing ? 'scan-frame--cropping' : ''}`} ref={frameRef}>
                {previewUrl ? (
                  <img src={previewUrl} alt="扫描预览" draggable={false} />
                ) : (
                  <span className="scan-frame-empty" aria-hidden="true" />
                )}
                {cropEditing && previewUrl && !previewBusy && (
                  <CropOverlay frameRef={frameRef} quad={quad} onChange={setQuad} />
                )}
              </div>
              {(decodeBusy || previewBusy) && (
                <div className="scan-stage-busy" role="status">
                  <LoaderCircle size={22} className="spin" aria-hidden="true" />
                  <span>{decodeBusy ? '正在读取图片…' : '正在生成预览…'}</span>
                </div>
              )}
              {cropEditing && !previewBusy && (
                <p className="scan-crop-hint">拖动四个角，让它们贴住纸张边缘</p>
              )}
            </>
          )}
        </div>

        <div className="scan-controls">
          {fatalImageError ? (
            <div className="scan-actions">
              <button type="button" className="btn btn-scan-ghost" onClick={handleSkip} disabled={saveBusy}>
                <SkipForward size={17} aria-hidden="true" />
                {index < files.length - 1 ? '跳过这张' : '取消'}
              </button>
              <button type="button" className="btn btn-scan-primary" onClick={acceptOriginal} disabled={saveBusy}>
                <Check size={18} aria-hidden="true" />
                保留原图并继续
              </button>
            </div>
          ) : cropEditing ? (
            <div className="scan-actions scan-actions--crop">
              <button
                type="button"
                className="btn btn-scan-ghost"
                onClick={() => setQuad(FULL_QUAD)}
                disabled={isFullQuadNormalized(quad)}
              >
                恢复整张
              </button>
              <div className="scan-actions-main">
                <button type="button" className="btn btn-scan-ghost" onClick={cancelCropEditing}>
                  取消
                </button>
                <button type="button" className="btn btn-scan-primary" onClick={applyCropEditing}>
                  <Crop size={17} aria-hidden="true" />
                  应用裁剪
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="scan-filter-head">
                <span>扫描效果</span>
                <small>{activeFilter.hint}</small>
              </div>
              <div
                className="scan-filters"
                role="radiogroup"
                aria-label="扫描效果"
                onKeyDown={handleFilterKeyDown}
              >
                {SCAN_FILTERS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={filter === option.value}
                    tabIndex={filter === option.value ? 0 : -1}
                    className={`scan-filter ${filter === option.value ? 'scan-filter--active' : ''}`}
                    onClick={() => setFilter(option.value)}
                    disabled={saveBusy}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              <div className="scan-tools">
                <button
                  type="button"
                  className="scan-tool"
                  onClick={rotate}
                  title="旋转 90°；如有裁剪边角，旋转后会重置"
                  disabled={saveBusy || previewBusy || decodeBusy}
                >
                  <RotateCw size={16} aria-hidden="true" />
                  旋转
                  {rotation !== 0 && <span className="scan-tool-value">{rotation}°</span>}
                </button>
                <button
                  type="button"
                  className="scan-tool"
                  onClick={startCropEditing}
                  disabled={saveBusy || previewBusy || decodeBusy}
                >
                  <Crop size={16} aria-hidden="true" />
                  {cropIsActive ? '调整边角' : '裁剪矫正'}
                </button>
                <span className="scan-tools-note">
                  {cropIsActive ? '已应用边角矫正' : '默认保留整张图片'}
                </span>
              </div>
              {saveError && (
                <p className="scan-inline-error" role="alert">
                  <TriangleAlert size={15} aria-hidden="true" />
                  {saveError}
                </p>
              )}
              <div className="scan-actions">
                <button
                  type="button"
                  className="btn btn-scan-ghost"
                  onClick={handleSkip}
                  disabled={saveBusy}
                >
                  <SkipForward size={17} aria-hidden="true" />
                  {files.length > 1 ? '跳过这张' : '取消'}
                </button>
                <button
                  type="button"
                  className="btn btn-scan-primary"
                  onClick={handleSave}
                  disabled={saveBusy || previewBusy || decodeBusy || !decoded}
                >
                  {saveBusy ? (
                    <LoaderCircle size={18} className="spin" aria-hidden="true" />
                  ) : (
                    <Check size={18} aria-hidden="true" />
                  )}
                  {saveBusy ? '正在保存…' : transformed ? '保存扫描件' : '保存原图'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}

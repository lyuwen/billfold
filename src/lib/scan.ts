import { SCAN_MAX_DIMENSION, SCAN_PREVIEW_DIMENSION } from '../constants';

export type ScanFilter = 'original' | 'enhance' | 'gray' | 'bw';
export type Rotation = 0 | 90 | 180 | 270;

export interface Corner {
  x: number;
  y: number;
}

/** Top-left, top-right, bottom-right, bottom-left — normalized to 0..1. */
export type Quad = [Corner, Corner, Corner, Corner];

export interface ScanSettings {
  rotation: Rotation;
  quad: Quad;
  crop: boolean;
  filter: ScanFilter;
}

export interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  dispose: () => void;
}

export interface RenderScanOptions {
  maxDimension?: number;
  quality?: number;
}

export interface RenderScanResult {
  blob: Blob;
  width: number;
  height: number;
}

export const SCAN_FILTERS: { value: ScanFilter; label: string; hint: string }[] = [
  { value: 'enhance', label: '原色增强', hint: '提亮纸面、压暗文字，保留印章颜色' },
  { value: 'gray', label: '灰度', hint: '适合以文字为主的材料' },
  { value: 'bw', label: '黑白', hint: '适合表格、证明等纯文字页' },
  { value: 'original', label: '原图', hint: '不做处理，保留原始文件' },
];

export const FULL_QUAD: Quad = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isFullQuad(quad: Quad): boolean {
  return quad.every((corner, index) => {
    const expected = FULL_QUAD[index];
    return Math.abs(corner.x - expected.x) < 0.001 && Math.abs(corner.y - expected.y) < 0.001;
  });
}

/**
 * Keeps one dragged corner inside the image and on the correct side of its
 * neighbours, so the four points can never cross into a bow-tie shape.
 */
export function moveQuadCorner(quad: Quad, index: number, x: number, y: number): Quad {
  const next: Quad = quad.map((corner) => ({ ...corner })) as Quad;
  const minGap = 0.02;
  let nextX = clamp(x, 0, 1);
  let nextY = clamp(y, 0, 1);

  if (index === 0) {
    nextX = Math.min(nextX, next[1].x - minGap);
    nextY = Math.min(nextY, next[3].y - minGap);
  } else if (index === 1) {
    nextX = Math.max(nextX, next[0].x + minGap);
    nextY = Math.min(nextY, next[2].y - minGap);
  } else if (index === 2) {
    nextX = Math.max(nextX, next[3].x + minGap);
    nextY = Math.max(nextY, next[1].y + minGap);
  } else {
    nextX = Math.min(nextX, next[2].x - minGap);
    nextY = Math.max(nextY, next[0].y + minGap);
  }

  next[index] = { x: clamp(nextX, 0, 1), y: clamp(nextY, 0, 1) };
  return next;
}

export function isFullQuadNormalized(quad: Quad): boolean {
  return isFullQuad(quad);
}

/**
 * Decode with EXIF orientation applied. createImageBitmap is preferred because
 * it decodes off the main thread; an <img> fallback supports older browsers.
 */
export async function decodeImageFile(file: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        dispose: () => bitmap.close(),
      };
    } catch {
      // Try the fallback below.
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = 'async';
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) {
      throw new Error('图片尺寸无效');
    }
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      dispose: () => URL.revokeObjectURL(url),
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

/** Draw the decoded image with optional clockwise rotation, capped in size. */
export function drawOrientedCanvas(
  decoded: DecodedImage,
  rotation: Rotation,
  maxDimension: number,
): HTMLCanvasElement {
  const scale = Math.min(1, maxDimension / Math.max(decoded.width, decoded.height));
  const drawWidth = decoded.width * scale;
  const drawHeight = decoded.height * scale;
  const swap = rotation === 90 || rotation === 270;
  const canvas = createCanvas(swap ? drawHeight : drawWidth, swap ? drawWidth : drawHeight);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('浏览器暂不支持图片处理');

  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate((rotation * Math.PI) / 180);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(decoded.source, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
  return canvas;
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('无法生成扫描图片'));
      },
      'image/jpeg',
      quality,
    );
  });
}

export interface PixelPoint {
  x: number;
  y: number;
}

function solveLinearSystem(matrix: number[][], vector: number[]): number[] | null {
  const size = vector.length;
  const augmented = matrix.map((row, rowIndex) => [...row, vector[rowIndex]]);

  for (let column = 0; column < size; column += 1) {
    let pivotRow = column;
    for (let row = column + 1; row < size; row += 1) {
      if (Math.abs(augmented[row][column]) > Math.abs(augmented[pivotRow][column])) {
        pivotRow = row;
      }
    }
    if (Math.abs(augmented[pivotRow][column]) < 1e-10) return null;
    if (pivotRow !== column) {
      [augmented[column], augmented[pivotRow]] = [augmented[pivotRow], augmented[column]];
    }
    const pivot = augmented[column][column];
    for (let entry = column; entry <= size; entry += 1) {
      augmented[column][entry] /= pivot;
    }
    for (let row = 0; row < size; row += 1) {
      if (row === column) continue;
      const factor = augmented[row][column];
      if (factor === 0) continue;
      for (let entry = column; entry <= size; entry += 1) {
        augmented[row][entry] -= factor * augmented[column][entry];
      }
    }
  }

  return augmented.map((row) => row[size]);
}

/**
 * Coefficient order: [a, b, c, d, e, f, g, h], mapping
 *   sourceX = (a*x + b*y + c) / (g*x + h*y + 1)
 *   sourceY = (d*x + e*y + f) / (g*x + h*y + 1)
 * where (x, y) are coordinates in the destination rectangle.
 */
export function solvePerspectiveTransform(
  destination: PixelPoint[],
  source: PixelPoint[],
): number[] | null {
  if (destination.length !== 4 || source.length !== 4) return null;
  const matrix: number[][] = [];
  const vector: number[] = [];
  for (let index = 0; index < 4; index += 1) {
    const { x, y } = destination[index];
    const { x: u, y: v } = source[index];
    matrix.push([x, y, 1, 0, 0, 0, -x * u, -y * u]);
    vector.push(u);
    matrix.push([0, 0, 0, x, y, 1, -x * v, -y * v]);
    vector.push(v);
  }
  return solveLinearSystem(matrix, vector);
}

function sampleBilinear(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  sourceX: number,
  sourceY: number,
  target: Uint8ClampedArray,
  targetOffset: number,
): void {
  const clampedX = clamp(sourceX, 0, width - 1);
  const clampedY = clamp(sourceY, 0, height - 1);
  const x0 = Math.floor(clampedX);
  const y0 = Math.floor(clampedY);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const wx = clampedX - x0;
  const wy = clampedY - y0;
  const topLeft = (y0 * width + x0) * 4;
  const topRight = (y0 * width + x1) * 4;
  const bottomLeft = (y1 * width + x0) * 4;
  const bottomRight = (y1 * width + x1) * 4;
  const topWeight = 1 - wy;
  const bottomWeight = wy;
  const leftWeight = 1 - wx;
  const rightWeight = wx;
  target[targetOffset] =
    data[topLeft] * topWeight * leftWeight +
    data[topRight] * topWeight * rightWeight +
    data[bottomLeft] * bottomWeight * leftWeight +
    data[bottomRight] * bottomWeight * rightWeight;
  target[targetOffset + 1] =
    data[topLeft + 1] * topWeight * leftWeight +
    data[topRight + 1] * topWeight * rightWeight +
    data[bottomLeft + 1] * bottomWeight * leftWeight +
    data[bottomRight + 1] * bottomWeight * rightWeight;
  target[targetOffset + 2] =
    data[topLeft + 2] * topWeight * leftWeight +
    data[topRight + 2] * topWeight * rightWeight +
    data[bottomLeft + 2] * bottomWeight * leftWeight +
    data[bottomRight + 2] * bottomWeight * rightWeight;
  target[targetOffset + 3] = 255;
}

/** Perspective-correct the selected quadrilateral into a rectangular image. */
export function cropQuadrilateral(
  canvas: HTMLCanvasElement,
  quad: Quad,
  maxDimension: number,
): HTMLCanvasElement {
  if (isFullQuad(quad)) return canvas;
  const width = canvas.width;
  const height = canvas.height;
  const points = quad.map((corner) => ({ x: corner.x * width, y: corner.y * height }));
  const topWidth = Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y);
  const bottomWidth = Math.hypot(points[2].x - points[3].x, points[2].y - points[3].y);
  const leftHeight = Math.hypot(points[3].x - points[0].x, points[3].y - points[0].y);
  const rightHeight = Math.hypot(points[2].x - points[1].x, points[2].y - points[1].y);
  const measuredWidth = Math.max(1, Math.max(topWidth, bottomWidth));
  const measuredHeight = Math.max(1, Math.max(leftHeight, rightHeight));
  const scale = Math.min(1, maxDimension / Math.max(measuredWidth, measuredHeight));
  const outputWidth = Math.max(1, Math.round(measuredWidth * scale));
  const outputHeight = Math.max(1, Math.round(measuredHeight * scale));

  const transform = solvePerspectiveTransform(
    [
      { x: 0, y: 0 },
      { x: outputWidth, y: 0 },
      { x: outputWidth, y: outputHeight },
      { x: 0, y: outputHeight },
    ],
    points,
  );
  if (!transform) return canvas;

  const sourceContext = canvas.getContext('2d', { willReadFrequently: true });
  if (!sourceContext) return canvas;
  const source = sourceContext.getImageData(0, 0, width, height);
  const output = createCanvas(outputWidth, outputHeight);
  const outputContext = output.getContext('2d');
  if (!outputContext) return canvas;
  const target = outputContext.createImageData(outputWidth, outputHeight);
  const [a, b, c, d, e, f, g, h] = transform;

  for (let y = 0; y < outputHeight; y += 1) {
    const py = y + 0.5;
    for (let x = 0; x < outputWidth; x += 1) {
      const px = x + 0.5;
      const denominator = g * px + h * py + 1;
      if (Math.abs(denominator) < 1e-10) continue;
      const sourceX = (a * px + b * py + c) / denominator;
      const sourceY = (d * px + e * py + f) / denominator;
      sampleBilinear(
        source.data,
        width,
        height,
        sourceX,
        sourceY,
        target.data,
        (y * outputWidth + x) * 4,
      );
    }
  }
  outputContext.putImageData(target, 0, 0);
  return output;
}

interface BackgroundGrid {
  values: Float32Array;
  columns: number;
  rows: number;
  cellSize: number;
}

/**
 * Estimate the local paper brightness. A high percentile inside each coarse
 * cell ignores dark ink while still following uneven lighting and shadows.
 */
function estimateBackground(
  luminance: Uint8Array,
  width: number,
  height: number,
): BackgroundGrid {
  // Keep cells large enough that ordinary text strokes do not become their own
  // "background" on small images; large scans still follow lighting smoothly.
  const cellSize = Math.max(16, Math.ceil(Math.max(width, height) / 56));
  const columns = Math.ceil(width / cellSize);
  const rows = Math.ceil(height / cellSize);
  const values = new Float32Array(columns * rows);

  for (let row = 0; row < rows; row += 1) {
    const startY = row * cellSize;
    const endY = Math.min(height, startY + cellSize);
    for (let column = 0; column < columns; column += 1) {
      const startX = column * cellSize;
      const endX = Math.min(width, startX + cellSize);
      const histogram = new Uint32Array(256);
      let count = 0;
      for (let y = startY; y < endY; y += 1) {
        let offset = y * width + startX;
        for (let x = startX; x < endX; x += 1) {
          histogram[luminance[offset]] += 1;
          count += 1;
          offset += 1;
        }
      }
      const target = Math.max(1, Math.ceil(count * 0.88));
      let cumulative = 0;
      let value = 255;
      for (let tone = 0; tone < 256; tone += 1) {
        cumulative += histogram[tone];
        if (cumulative >= target) {
          value = tone;
          break;
        }
      }
      values[row * columns + column] = Math.max(20, value);
    }
  }
  return { values, columns, rows, cellSize };
}

function backgroundAt(grid: BackgroundGrid, x: number, y: number): number {
  const gridX = x / grid.cellSize - 0.5;
  const gridY = y / grid.cellSize - 0.5;
  const x0 = Math.floor(gridX);
  const y0 = Math.floor(gridY);
  const tx = gridX - x0;
  const ty = gridY - y0;
  const left = Math.min(grid.columns - 1, Math.max(0, x0));
  const right = Math.min(grid.columns - 1, Math.max(0, x0 + 1));
  const top = Math.min(grid.rows - 1, Math.max(0, y0));
  const bottom = Math.min(grid.rows - 1, Math.max(0, y0 + 1));
  const topLeft = grid.values[top * grid.columns + left];
  const topRight = grid.values[top * grid.columns + right];
  const bottomLeft = grid.values[bottom * grid.columns + left];
  const bottomRight = grid.values[bottom * grid.columns + right];
  const topValue = topLeft + (topRight - topLeft) * tx;
  const bottomValue = bottomLeft + (bottomRight - bottomLeft) * tx;
  return topValue + (bottomValue - topValue) * ty;
}

/**
 * A scan-style document filter over RGBA data.
 * - enhance: flat-field lighting correction plus contrast;
 * - gray: the same correction in grayscale;
 * - bw: a soft threshold for clean black-on-white pages.
 */
export function applyScanFilter(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  filter: Exclude<ScanFilter, 'original'>,
): void {
  const luminance = new Uint8Array(width * height);
  for (let index = 0, offset = 0; index < luminance.length; index += 1, offset += 4) {
    luminance[index] = Math.round(
      (data[offset] * 299 + data[offset + 1] * 587 + data[offset + 2] * 114) / 1000,
    );
  }
  const background = estimateBackground(luminance, width, height);
  const blackPoint = 26;
  const whitePoint = 244;
  const contrastRange = whitePoint - blackPoint;
  const bwBlack = 138;
  const bwWhite = 210;

  let pixelIndex = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = pixelIndex * 4;
      const paper = backgroundAt(background, x, y);
      const ratio = 246 / Math.max(20, paper);
      const red = data[offset] * ratio;
      const green = data[offset + 1] * ratio;
      const blue = data[offset + 2] * ratio;

      if (filter === 'enhance') {
        data[offset] = ((red - blackPoint) * 255) / contrastRange;
        data[offset + 1] = ((green - blackPoint) * 255) / contrastRange;
        data[offset + 2] = ((blue - blackPoint) * 255) / contrastRange;
      } else {
        const gray = (red * 299 + green * 587 + blue * 114) / 1000;
        const stretched = ((gray - blackPoint) * 255) / contrastRange;
        if (filter === 'gray') {
          data[offset] = stretched;
          data[offset + 1] = stretched;
          data[offset + 2] = stretched;
        } else {
          const binary = ((stretched - bwBlack) * 255) / (bwWhite - bwBlack);
          data[offset] = binary;
          data[offset + 1] = binary;
          data[offset + 2] = binary;
        }
      }
      data[offset + 3] = 255;
      pixelIndex += 1;
    }
  }
}

export async function renderScan(
  decoded: DecodedImage,
  settings: ScanSettings,
  options: RenderScanOptions = {},
): Promise<RenderScanResult> {
  const maxDimension = options.maxDimension ?? SCAN_MAX_DIMENSION;
  const quality = options.quality ?? 0.9;
  const oriented = drawOrientedCanvas(decoded, settings.rotation, maxDimension);
  let output = oriented;
  if (settings.crop && !isFullQuad(settings.quad)) {
    output = cropQuadrilateral(oriented, settings.quad, maxDimension);
  }
  if (settings.filter !== 'original') {
    const context = output.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('浏览器暂不支持图片处理');
    const imageData = context.getImageData(0, 0, output.width, output.height);
    applyScanFilter(imageData.data, output.width, output.height, settings.filter);
    context.putImageData(imageData, 0, 0);
  }
  const blob = await canvasToJpeg(output, quality);
  return { blob, width: output.width, height: output.height };
}

export const SCAN_PREVIEW_OPTIONS: RenderScanOptions = {
  maxDimension: SCAN_PREVIEW_DIMENSION,
  quality: 0.78,
};

export const SCAN_FINAL_OPTIONS: RenderScanOptions = {
  maxDimension: SCAN_MAX_DIMENSION,
  quality: 0.9,
};

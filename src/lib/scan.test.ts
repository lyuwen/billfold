import { describe, expect, it } from 'vitest';
import {
  FULL_QUAD,
  applyScanFilter,
  isFullQuadNormalized,
  moveQuadCorner,
  solvePerspectiveTransform,
} from './scan';

describe('perspective maths', () => {
  it('maps destination corners exactly onto the source quadrilateral', () => {
    const destination = [
      { x: 0, y: 0 },
      { x: 300, y: 0 },
      { x: 300, y: 200 },
      { x: 0, y: 200 },
    ];
    const source = [
      { x: 20, y: 15 },
      { x: 380, y: 45 },
      { x: 410, y: 710 },
      { x: 5, y: 680 },
    ];
    const transform = solvePerspectiveTransform(destination, source);
    expect(transform).not.toBeNull();
    const [a, b, c, d, e, f, g, h] = transform!;
    destination.forEach((point, index) => {
      const denominator = g * point.x + h * point.y + 1;
      const x = (a * point.x + b * point.y + c) / denominator;
      const y = (d * point.x + e * point.y + f) / denominator;
      expect(x).toBeCloseTo(source[index].x, 6);
      expect(y).toBeCloseTo(source[index].y, 6);
    });
  });

  it('returns null for a degenerate quadrilateral', () => {
    const line = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 200, y: 0 },
      { x: 300, y: 0 },
    ];
    expect(
      solvePerspectiveTransform(
        [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
          { x: 100, y: 100 },
          { x: 0, y: 100 },
        ],
        line,
      ),
    ).toBeNull();
  });
});

describe('corner dragging', () => {
  it('clamps a dragged corner to the image and prevents crossed edges', () => {
    const moved = moveQuadCorner(FULL_QUAD, 0, 5, -3);
    expect(moved[0].x).toBeLessThan(moved[1].x);
    expect(moved[0].y).toBeLessThan(moved[3].y);
    expect(moved[0].x).toBeGreaterThanOrEqual(0);
    expect(moved[0].y).toBeGreaterThanOrEqual(0);
  });

  it('recognizes the untouched full-image quad', () => {
    expect(isFullQuadNormalized(FULL_QUAD)).toBe(true);
    expect(isFullQuadNormalized(moveQuadCorner(FULL_QUAD, 2, 0.8, 0.8))).toBe(false);
  });
});

describe('document filters', () => {
  function makeImage(width: number, height: number) {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const offset = (y * width + x) * 4;
        // A paper background with a soft shadow on the left, plus dark ink.
        const shadow = Math.round(150 + (x / width) * 100);
        const ink = x > 20 && x < 42 && y > 14 && y < 34;
        const redStamp = x > 48 && x < 58 && y > 28 && y < 38;
        data[offset] = ink ? 32 : redStamp ? 205 : shadow;
        data[offset + 1] = ink ? 32 : redStamp ? 48 : shadow;
        data[offset + 2] = ink ? 32 : redStamp ? 42 : shadow;
        data[offset + 3] = 255;
      }
    }
    return data;
  }

  it('flattens uneven lighting while keeping paper white after enhancement', () => {
    const width = 72;
    const height = 56;
    const data = makeImage(width, height);
    applyScanFilter(data, width, height, 'enhance');

    const paperAtLeft = (26 * width + 12) * 4;
    const paperAtRight = (6 * width + 66) * 4;
    const ink = (20 * width + 28) * 4;
    const redStamp = (32 * width + 52) * 4;
    expect(data[paperAtLeft]).toBeGreaterThan(235);
    expect(data[paperAtRight]).toBeGreaterThan(235);
    expect(data[ink]).toBeLessThan(60);
    expect(data[redStamp]).toBeGreaterThan(data[redStamp + 1] + 30);
    for (let index = 3; index < data.length; index += 4) {
      expect(data[index]).toBe(255);
    }
  });

  it('turns a grayscale document into clean black ink on white paper', () => {
    const width = 72;
    const height = 56;
    const data = makeImage(width, height);
    applyScanFilter(data, width, height, 'gray');
    const ink = (20 * width + 28) * 4;
    const paper = (6 * width + 66) * 4;
    expect(data[ink]).toBeLessThan(80);
    expect(data[paper]).toBeGreaterThan(235);
    expect(data[ink]).toBe(data[ink + 1]);
    expect(data[ink]).toBe(data[ink + 2]);

    const bw = makeImage(width, height);
    applyScanFilter(bw, width, height, 'bw');
    expect(bw[ink]).toBe(0);
    expect(bw[ink + 1]).toBe(0);
    expect(bw[ink + 2]).toBe(0);
    expect(bw[paper]).toBe(255);
  });
});

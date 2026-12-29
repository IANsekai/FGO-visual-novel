import type { CharacterFigureMetadata } from "../data/atlas";
import { STAGE_HEIGHT } from "../adv/constants";

const FACE_PAGE_SIZE = 1024;
const DEFAULT_FACE_SIZE = 256;
const DEFAULT_FIGURE_HEIGHT = 1024;
const DEFAULT_FIGURE_BASELINE = 768;

export interface CharacterFaceRegion {
  sourceX: number;
  sourceY: number;
  width: number;
  height: number;
}

export interface CharacterContentRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface CharacterCenterCorrection {
  x: number;
  y: number;
}

export interface CharacterFaceAlignment {
  dx: number;
  dy: number;
}

const ZERO_FACE_ALIGNMENT: CharacterFaceAlignment = { dx: 0, dy: 0 };

/**
 * Some merged Atlas sheets contain face cells that were extracted a few pixels
 * away from the body bitmap (for example CN 1098257910 is 10px left / 2px up).
 * Compare a face cell against the body region around its metadata position and
 * return the shift only when it clearly improves the match. The caller passes
 * `base` cropped as (faceX - range, faceY - range, cellWidth + 2*range, ...).
 */
export function resolveCharacterFaceAlignment(
  cell: ArrayLike<number>,
  base: ArrayLike<number>,
  cellWidth: number,
  cellHeight: number,
  baseWidth: number,
  baseHeight: number,
  range: number,
): CharacterFaceAlignment {
  if (
    cellWidth <= 0 || cellHeight <= 0 || range < 2
    || baseWidth < cellWidth + range * 2 || baseHeight < cellHeight + range * 2
  ) {
    return ZERO_FACE_ALIGNMENT;
  }
  const pixelCount = cellWidth * cellHeight;
  if (cell.length < pixelCount * 4 || base.length < baseWidth * baseHeight * 4) {
    return ZERO_FACE_ALIGNMENT;
  }
  const luminance = (data: ArrayLike<number>, index: number) => (
    data[index] * 299 + data[index + 1] * 587 + data[index + 2] * 114
  ) / 1000;
  const errorAt = (dx: number, dy: number, step: number) => {
    const baseX = range + dx;
    const baseY = range + dy;
    if (baseX < 0 || baseY < 0 || baseX + cellWidth > baseWidth || baseY + cellHeight > baseHeight) {
      return Number.POSITIVE_INFINITY;
    }
    let total = 0;
    let count = 0;
    for (let y = 0; y < cellHeight; y += step) {
      const cellRow = y * cellWidth * 4;
      const baseRow = ((baseY + y) * baseWidth + baseX) * 4;
      for (let x = 0; x < cellWidth; x += step) {
        total += Math.abs(luminance(cell, cellRow + x * 4) - luminance(base, baseRow + x * 4));
        count += 1;
      }
    }
    return count > 0 ? total / count : Number.POSITIVE_INFINITY;
  };

  let best = { error: Number.POSITIVE_INFINITY, dx: 0, dy: 0 };
  // Coarse search (2px translation steps, every 4th pixel) followed by a
  // 1px local refinement. Reading only two small crops keeps this in the
  // low-millisecond range for a 256px face sheet.
  for (let dy = -range; dy <= range; dy += 2) {
    for (let dx = -range; dx <= range; dx += 2) {
      const error = errorAt(dx, dy, 4);
      if (error < best.error) best = { error, dx, dy };
    }
  }
  const coarse = best;
  if (!Number.isFinite(coarse.error)) return ZERO_FACE_ALIGNMENT;
  for (let dy = coarse.dy - 2; dy <= coarse.dy + 2; dy += 1) {
    for (let dx = coarse.dx - 2; dx <= coarse.dx + 2; dx += 1) {
      const error = errorAt(dx, dy, 1);
      if (error < best.error) best = { error, dx, dy };
    }
  }
  const baseline = errorAt(0, 0, 1);
  if (!Number.isFinite(best.error) || !Number.isFinite(baseline)) return ZERO_FACE_ALIGNMENT;
  const clearlyBetter = best.error < baseline * 0.55 && best.error < 20;
  return clearlyBetter ? { dx: best.dx, dy: best.dy } : ZERO_FACE_ALIGNMENT;
}

/**
 * Finds the smallest rectangle containing pixels whose alpha channel is above
 * the supplied threshold. Pixels with RGB data but zero alpha are ignored.
 */
export function resolveCharacterAlphaContentRect(
  data: ArrayLike<number>,
  width: number,
  height: number,
  alphaThreshold = 0,
): CharacterContentRect | null {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    return null;
  }

  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;

  for (let y = 0; y < height; y += 1) {
    const rowStart = y * width * 4;
    for (let x = 0; x < width; x += 1) {
      if ((data[rowStart + x * 4 + 3] ?? 0) <= alphaThreshold) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }

  if (right < left || bottom < top) return null;
  return {
    left,
    top,
    width: right - left + 1,
    height: bottom - top + 1,
  };
}

/**
 * Calculates a normalized correction from a proportional character content
 * rectangle. The rectangle describes the non-transparent figure area without
 * inspecting individual pixels; 1 means 100% of the square figure canvas.
 */
export function resolveCharacterCenterCorrection(
  content: CharacterContentRect,
  stageSize = 1024,
): CharacterCenterCorrection {
  const contentCenterX = content.left + content.width / 2;
  const contentCenterY = content.top + content.height / 2;

  return {
    x: (stageSize / 2 - contentCenterX) / stageSize,
    y: (contentCenterY - stageSize / 2) / stageSize,
  };
}

/**
 * Atlas occasionally stores a story figure on a canvas wider than the
 * standard 1024px stage canvas. Keep the complete source canvas so the
 * renderer can scale it down instead of cropping its sides.
 */
export function resolveCharacterCanvasSize(figureWidth: number, figureHeight: number) {
  return Math.max(FACE_PAGE_SIZE, figureWidth, figureHeight);
}

/** Atlas Scene places the source bitmap at the stage's top minus offsetY.
 * Keep transparent margins: they are part of the authored figure placement. */
export function resolveCharacterFigurePlacement(
  figureWidth: number,
  figureHeight: number,
  metadata: CharacterFigureMetadata | null,
) {
  const canvasSize = resolveCharacterCanvasSize(figureWidth, figureHeight);
  return {
    canvasSize,
    // Atlas Scene applies offsetX to both its wrapper and the source bitmap.
    left: (canvasSize - figureWidth) / 2 + 2 * (metadata?.offsetX ?? 0),
    top: (canvasSize - STAGE_HEIGHT) / 2 - (metadata?.offsetY ?? 0),
  };
}

export function resolveCharacterBodyHeight(
  figureHeight: number,
  metadata: CharacterFigureMetadata | null,
) {
  const faceWidth = metadata?.extendData.faceSizeRect?.[0]
    ?? metadata?.extendData.faceSize
    ?? DEFAULT_FACE_SIZE;
  const faceHeight = metadata?.extendData.faceSizeRect?.[1]
    ?? metadata?.extendData.faceSize
    ?? DEFAULT_FACE_SIZE;
  return faceWidth === DEFAULT_FACE_SIZE
    && faceHeight === DEFAULT_FACE_SIZE
    && figureHeight === DEFAULT_FIGURE_HEIGHT
    ? figureHeight - faceHeight
    : figureHeight;
}

export function resolveCharacterBaselineTop(
  bodyHeight: number,
  baseline = DEFAULT_FIGURE_BASELINE,
) {
  return baseline - bodyHeight;
}

export function resolveCharacterFaceRegion(
  face: number,
  figureHeight: number,
  metadata: CharacterFigureMetadata,
): CharacterFaceRegion | null {
  if (!Number.isInteger(face) || face <= 0) return null;

  const width = metadata.extendData.faceSizeRect?.[0]
    ?? metadata.extendData.faceSize
    ?? DEFAULT_FACE_SIZE;
  const height = metadata.extendData.faceSizeRect?.[1]
    ?? metadata.extendData.faceSize
    ?? DEFAULT_FACE_SIZE;
  if (width <= 0 || height <= 0) return null;

  const perRow = Math.max(1, Math.floor(FACE_PAGE_SIZE / width));
  const faceIndex = face - 1;
  const column = faceIndex % perRow;
  const row = Math.floor(faceIndex / perRow);
  const page = Math.floor(row / perRow);
  const rowInPage = row % perRow;
  const embeddedFaceRow = width === DEFAULT_FACE_SIZE
    && height === DEFAULT_FACE_SIZE
    && figureHeight === DEFAULT_FIGURE_HEIGHT;

  return {
    sourceX: column * width,
    sourceY: embeddedFaceRow
      ? DEFAULT_FIGURE_HEIGHT - DEFAULT_FACE_SIZE + height * row
      : figureHeight + FACE_PAGE_SIZE * page + rowInPage * height,
    width,
    height,
  };
}

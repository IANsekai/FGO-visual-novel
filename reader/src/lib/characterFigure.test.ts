import { describe, expect, it } from "vitest";
import type { CharacterFigureMetadata } from "../data/atlas";
import {
  resolveCharacterBaselineTop,
  resolveCharacterFigurePlacement,
  resolveCharacterAlphaContentRect,
  resolveCharacterCenterCorrection,
  resolveCharacterCanvasSize,
  resolveCharacterBodyHeight,
  resolveCharacterFaceRegion,
  resolveCharacterFaceAlignment,
} from "./characterFigure";

const metadata: CharacterFigureMetadata = {
  id: 1098255100,
  faceX: 388,
  faceY: 160,
  offsetX: -5,
  offsetY: 152,
  extendData: {},
};

describe("character figure helpers", () => {
  it("detects a shifted face cell and leaves aligned cells alone", () => {
    const baseWidth = 48;
    const baseHeight = 48;
    const cellWidth = 24;
    const cellHeight = 24;
    const range = 8;
    const base = new Uint8ClampedArray(baseWidth * baseHeight * 4);
    for (let y = 0; y < baseHeight; y += 1) {
      for (let x = 0; x < baseWidth; x += 1) {
        const index = (y * baseWidth + x) * 4;
        const value = (x * 37 + y * 73 + ((x * x + y * 3) % 29) * 11) % 256;
        base[index] = value;
        base[index + 1] = (value * 3) % 256;
        base[index + 2] = (value * 7) % 256;
        base[index + 3] = 255;
      }
    }
    const cropCell = (offsetX: number, offsetY: number) => {
      const cell = new Uint8ClampedArray(cellWidth * cellHeight * 4);
      for (let y = 0; y < cellHeight; y += 1) {
        for (let x = 0; x < cellWidth; x += 1) {
          const source = ((offsetY + y) * baseWidth + offsetX + x) * 4;
          const target = (y * cellWidth + x) * 4;
          cell.set(base.subarray(source, source + 4), target);
        }
      }
      return cell;
    };
    expect(resolveCharacterFaceAlignment(
      cropCell(range - 3, range + 2),
      base,
      cellWidth,
      cellHeight,
      baseWidth,
      baseHeight,
      range,
    )).toEqual({ dx: -3, dy: 2 });
    expect(resolveCharacterFaceAlignment(
      cropCell(range, range),
      base,
      cellWidth,
      cellHeight,
      baseWidth,
      baseHeight,
      range,
    )).toEqual({ dx: 0, dy: 0 });
  });

  it("aligns the bitmap with Atlas metadata without recentering transparent margins", () => {
    const placement = resolveCharacterFigurePlacement(1024, 1024, metadata);
    expect(placement).toEqual({ canvasSize: 1024, left: -10, top: 72 });
    // Stage center (288) - half canvas (512) + bitmap top = -offsetY.
    expect(288 - placement.canvasSize / 2 + placement.top).toBe(-metadata.offsetY);
  });

  it("preserves source pixel scale and metadata alignment for oversized figures", () => {
    const placement = resolveCharacterFigurePlacement(2048, 1200, metadata);
    expect(placement).toEqual({ canvasSize: 2048, left: -10, top: 584 });
    expect(288 - placement.canvasSize / 2 + placement.top).toBe(-metadata.offsetY);
  });

  it("matches both Atlas horizontal offsets for the large offsets in 9415900310", () => {
    expect(resolveCharacterFigurePlacement(1024, 1024, { ...metadata, offsetX: 39 }).left).toBe(78);
    expect(resolveCharacterFigurePlacement(1024, 1024, { ...metadata, offsetX: -25 }).left).toBe(-50);
  });
  it("finds visible content while ignoring transparent pixels", () => {
    const data = new Uint8ClampedArray(4 * 4 * 4);
    const setPixel = (x: number, y: number, alpha: number) => {
      data[(y * 4 + x) * 4 + 3] = alpha;
    };
    data[0] = 255;
    data[1] = 64;
    data[2] = 32;
    setPixel(0, 0, 0);
    setPixel(1, 1, 0);
    setPixel(2, 1, 128);
    setPixel(3, 3, 255);

    expect(resolveCharacterAlphaContentRect(data, 4, 4)).toEqual({
      left: 2,
      top: 1,
      width: 2,
      height: 3,
    });
    expect(resolveCharacterAlphaContentRect(data, 4, 4, 200)).toEqual({
      left: 3,
      top: 3,
      width: 1,
      height: 1,
    });
  });

  it("returns no content when every pixel is transparent", () => {
    const data = new Uint8ClampedArray(2 * 3 * 4);
    expect(resolveCharacterAlphaContentRect(data, 2, 3)).toBeNull();
  });

  it("calculates the center from a proportional content rectangle", () => {
    expect(resolveCharacterCenterCorrection({
      left: 1,
      top: 2,
      width: 4,
      height: 4,
    }, 8)).toEqual({
      x: 0.125,
      y: 0,
    });
  });

  it("keeps wide Atlas canvases intact", () => {
    expect(resolveCharacterCanvasSize(1024, 1024)).toBe(1024);
    expect(resolveCharacterCanvasSize(2048, 1024)).toBe(2048);
  });

  it("uses the merged image's body baseline instead of a fixed viewport cut", () => {
    const standardBodyHeight = resolveCharacterBodyHeight(1024, metadata);
    const tallBodyHeight = resolveCharacterBodyHeight(1200, {
      ...metadata,
      extendData: { faceSizeRect: [512, 320] },
    });

    expect(standardBodyHeight).toBe(768);
    expect(tallBodyHeight).toBe(1200);
    expect(resolveCharacterBaselineTop(standardBodyHeight) + standardBodyHeight).toBe(768);
    expect(resolveCharacterBaselineTop(tallBodyHeight) + tallBodyHeight).toBe(768);
  });

  it("locates standard 256px face differences in the merged sheet", () => {
    expect(resolveCharacterFaceRegion(14, 1024, metadata)).toEqual({
      sourceX: 256,
      sourceY: 1536,
      width: 256,
      height: 256,
    });
  });

  it("keeps the full body when the face cell is wider than 256px", () => {
    const wideFace = {
      ...metadata,
      extendData: { faceSizeRect: [264, 256] },
    };

    expect(resolveCharacterBodyHeight(1024, wideFace)).toBe(1024);
    expect(resolveCharacterFaceRegion(1, 1024, wideFace)).toEqual({
      sourceX: 0,
      sourceY: 1024,
      width: 264,
      height: 256,
    });
    expect(resolveCharacterFaceRegion(4, 1024, wideFace)).toEqual({
      sourceX: 0,
      sourceY: 1280,
      width: 264,
      height: 256,
    });
  });

  it("does not overlay a face when the script selects face zero", () => {
    expect(resolveCharacterFaceRegion(0, 1024, metadata)).toBeNull();
  });

  it("uses rectangular face metadata for nonstandard sheets", () => {
    expect(resolveCharacterFaceRegion(5, 1200, {
      ...metadata,
      extendData: { faceSizeRect: [512, 256] },
    })).toEqual({
      sourceX: 0,
      sourceY: 2224,
      width: 512,
      height: 256,
    });
  });
});

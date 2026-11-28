import { expect, test } from "vitest";
import {
  bottomClearance,
  cornerAfterKey,
  DEFAULT_PLACE,
  nearestCorner,
  parsePlace,
  project,
  restBoxes,
} from "./analyst-place";

const viewport = { width: 1440, height: 900 };
const insets = { top: 80, side: 16, bottom: { left: 16, right: 16 } };
const boxes = restBoxes({ width: 400, height: 300 }, viewport, insets);

test("a saved place is read back, and anything unexpected falls back to the default", () => {
  expect(parsePlace(JSON.stringify({ corner: "bottom-left", collapsed: true }))).toEqual({
    corner: "bottom-left",
    collapsed: true,
  });
  for (const raw of [
    null,
    "",
    "{",
    "[]",
    '{"corner":"middle","collapsed":false}',
    '{"corner":"top-left"}',
  ]) {
    expect(parsePlace(raw)).toEqual(DEFAULT_PLACE);
  }
});

test("arrow keys move between corners and stop at the edges", () => {
  expect(cornerAfterKey("top-right", "ArrowLeft")).toBe("top-left");
  expect(cornerAfterKey("top-right", "ArrowDown")).toBe("bottom-right");
  expect(cornerAfterKey("top-left", "ArrowLeft")).toBe("top-left");
  expect(cornerAfterKey("top-left", "Enter")).toBeNull();
});

test("a fling lands in the corner it was thrown toward, not the one it was dropped nearest", () => {
  const dropped = { x: 760, y: 300 };
  expect(nearestCorner(dropped, boxes)).toBe("top-right");
  const thrown = { x: dropped.x + project(-2000), y: dropped.y + project(1500) };
  expect(nearestCorner(thrown, boxes)).toBe("bottom-left");
});

test("a bottom corner keeps clear of the map's dock and controls", () => {
  const dock = { left: 520, right: 920, top: 830 };
  const zoom = { left: 1390, right: 1430, top: 760 };
  expect(bottomClearance("right", 400, viewport, { side: 16 }, [dock, zoom])).toBe(152);
  expect(bottomClearance("left", 400, viewport, { side: 16 }, [dock, zoom])).toBe(16);
});

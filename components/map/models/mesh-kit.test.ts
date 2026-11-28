import { describe, expect, it } from "vitest";
import {
  bounds,
  box,
  cylinder,
  lathe,
  merge,
  roundedBox,
  sphere,
  taperedBox,
  transform,
  volume,
} from "./mesh-kit";

const triangles = (mesh: { positions: Float32Array }) => mesh.positions.length / 9;

describe("mesh kit", () => {
  it("builds a box centered on its place, wound outward", () => {
    const mesh = box([2, 4, 6], { at: [10, 0, 3], shade: 0.5 });
    expect(triangles(mesh)).toBe(12);
    expect(bounds(mesh)).toEqual({ min: [9, -2, 0], max: [11, 2, 6] });
    expect(volume(mesh)).toBeCloseTo(48, 4);
    expect([...mesh.colors.slice(0, 3)]).toEqual([0.5, 0.5, 0.5]);
  });

  it("gives every triangle a unit normal that looks away from the center", () => {
    for (const mesh of [
      box([1, 2, 3]),
      cylinder(1, 2, { axis: "x" }),
      sphere([1, 2, 3]),
      roundedBox([2, 1, 1.5], 0.3, { radiusZ: 0.2 }),
      lathe(
        [
          [0.8, 0],
          [1, 0.3],
          [0.6, 0.8],
          [0, 1],
        ],
        { radii: [1.5, 1], at: [0, 0, -0.5] },
      ),
    ]) {
      for (let i = 0; i < mesh.positions.length; i += 9) {
        const normal = [...mesh.normals.slice(i, i + 3)];
        expect(Math.hypot(...normal)).toBeCloseTo(1, 5);
        const centroid = [0, 1, 2].map(
          (k) =>
            (mesh.positions[i + k] + mesh.positions[i + 3 + k] + mesh.positions[i + 6 + k]) / 3,
        );
        expect(
          normal[0] * centroid[0] + normal[1] * centroid[1] + normal[2] * centroid[2],
        ).toBeGreaterThan(0);
      }
    }
  });

  it("stands a tapered box on its base", () => {
    const mesh = taperedBox([2, 2], [1, 1], 3, { at: [0, 0, 1], topShift: [0, 0.5] });
    const { min, max } = bounds(mesh);
    expect(min[2]).toBe(1);
    expect(max[2]).toBe(4);
    expect(max[1]).toBe(1);
    // Frustum of a square pyramid: h / 3 * (A1 + A2 + sqrt(A1 * A2)).
    expect(volume(mesh)).toBeCloseTo((3 / 3) * (4 + 1 + 2), 4);
  });

  it("lays a cylinder along the asked axis, and closes a cone", () => {
    const along = bounds(cylinder(1, 6, { axis: "y", segments: 12 }));
    expect(along.min[1]).toBeCloseTo(-3);
    expect(along.max[1]).toBeCloseTo(3);
    const prism = (12 / 2) * Math.sin((2 * Math.PI) / 12) * 6;
    expect(volume(cylinder(1, 6, { segments: 12 }))).toBeCloseTo(prism, 4);
    expect(volume(cylinder(1, 6, { segments: 12, radiusEnd: 0 }))).toBeCloseTo(prism / 3, 4);
  });

  it("keeps faces outward through a mirror, and normals turned with a rotation", () => {
    const mirrored = transform(box([1, 2, 3], { at: [2, 0, 0] }), { scale: [-1, 1, 1] });
    expect(bounds(mirrored).max[0]).toBe(-1.5);
    expect(volume(mirrored)).toBeCloseTo(6, 4);
    // A quarter turn about z sends +x to +y.
    const turned = transform(box([4, 2, 2]), { rotate: [0, 0, 90], translate: [0, 0, 1] });
    const { min, max } = bounds(turned);
    expect(max[1]).toBeCloseTo(2);
    expect(max[0]).toBeCloseTo(1);
    expect(min[2]).toBeCloseTo(0);
    expect(volume(turned)).toBeCloseTo(16, 4);
  });

  it("merges parts without touching them", () => {
    const a = box([1, 1, 1]);
    const b = sphere(1);
    const both = merge(a, b);
    expect(triangles(both)).toBe(triangles(a) + triangles(b));
    expect(volume(both)).toBeCloseTo(volume(a) + volume(b), 4);
  });

  it("turns a profile into a solid: a prism, a cone, a dome on a flat base", () => {
    const prism = (12 / 2) * Math.sin((2 * Math.PI) / 12) * 6;
    const walls: [number, number][] = [
      [1, 0],
      [1, 6],
    ];
    expect(volume(lathe(walls, { segments: 12 }))).toBeCloseTo(prism, 4);
    const cone: [number, number][] = [
      [1, 0],
      [0, 6],
    ];
    expect(volume(lathe(cone, { segments: 12 }))).toBeCloseTo(prism / 3, 4);
    const dome = lathe(
      [
        [0.8, 0],
        [1, 0.2],
        [0.7, 0.6],
        [0, 0.8],
      ],
      { radii: [2, 1], segments: 16, at: [5, 0, 1] },
    );
    const { min, max } = bounds(dome);
    expect(min[2]).toBe(1);
    expect(max[2]).toBeCloseTo(1.8);
    expect(max[0] - min[0]).toBeCloseTo(4, 4);
    expect(max[1] - min[1]).toBeLessThan(2.001);
    expect(volume(dome)).toBeGreaterThan(0);
  });

  it("rounds a box's edges inside its size", () => {
    const mesh = roundedBox([2, 2, 2], 0.5, { at: [0, 0, 3] });
    expect(bounds(mesh)).toEqual({ min: [-1, -1, 2], max: [1, 1, 4] });
    // Between the box minus its rounded-off corners and the full box.
    expect(volume(mesh)).toBeGreaterThan(6);
    expect(volume(mesh)).toBeLessThan(8);
    // Square top and bottom: a rounded rectangle pushed up, with its exact prism area.
    const flat = roundedBox([2, 1, 1], 0.5, { radiusZ: 0, segments: 8 });
    // Inner rectangle 1 by 0, its sides pushed out 0.5 (area 1), and a 32-sided disc of radius 0.5.
    const disc = 16 * Math.sin(Math.PI / 16) * 0.25;
    expect(volume(flat)).toBeCloseTo(1 + disc, 4);
    expect(bounds(flat).max[2]).toBeCloseTo(0.5);
  });
});

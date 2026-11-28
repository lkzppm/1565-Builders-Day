import { describe, expect, it } from "vitest";
import { bounds, box, cylinder, merge, sphere, taperedBox, transform, volume } from "./mesh-kit";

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
    for (const mesh of [box([1, 2, 3]), cylinder(1, 2, { axis: "x" }), sphere([1, 2, 3])]) {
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
});

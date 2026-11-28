import { describe, expect, it } from "vitest";
import { SWARM_LEVELS } from "@/lib/swarm/types";
import { characterMesh } from "./character-meshes";
import { bounds, volume } from "./mesh-kit";

describe("character meshes", () => {
  for (const level of SWARM_LEVELS) {
    describe(level, () => {
      const mesh = characterMesh(level);
      const triangles = mesh.positions.length / 9;

      it("is one unit tall and stands on the ground", () => {
        const { min, max } = bounds(mesh);
        expect(max[2] - min[2]).toBeGreaterThan(0.98);
        expect(max[2] - min[2]).toBeLessThan(1.02);
        expect(Math.abs(min[2])).toBeLessThan(0.005);
      });

      it("is a closed solid within the triangle budget", () => {
        expect(volume(mesh)).toBeGreaterThan(0);
        expect(triangles).toBeGreaterThan(0);
        expect(triangles).toBeLessThanOrEqual(400);
        expect(mesh.normals.length).toBe(mesh.positions.length);
        expect(mesh.colors.length).toBe(mesh.positions.length);
      });

      it("keeps colors within 0..1 and its dark eyes on the front", () => {
        for (const value of mesh.colors) {
          expect(value).toBeGreaterThanOrEqual(0);
          expect(value).toBeLessThanOrEqual(1);
        }
        // The eyes are the only dark part, on the face that looks down +Y, in the upper half.
        let eyeY = 0;
        let eyeZ = 0;
        let eyeVertices = 0;
        for (let i = 0; i < mesh.colors.length; i += 3) {
          if (mesh.colors[i] < 0.2) {
            eyeY += mesh.positions[i + 1];
            eyeZ += mesh.positions[i + 2];
            eyeVertices++;
          }
        }
        expect(eyeVertices).toBeGreaterThan(0);
        expect(eyeY / eyeVertices).toBeGreaterThan(0.15);
        expect(eyeZ / eyeVertices).toBeGreaterThan(0.5);
      });

      it("is symmetric left to right", () => {
        const key = (x: number, y: number, z: number) =>
          [x, y, z].map((v) => Math.round(v * 1e4) + 0).join(",");
        const points = new Set<string>();
        for (let i = 0; i < mesh.positions.length; i += 3) {
          points.add(key(mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2]));
        }
        for (let i = 0; i < mesh.positions.length; i += 3) {
          const mirror = key(-mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2]);
          expect(points.has(mirror)).toBe(true);
        }
      });

      it("is built once and cached", () => {
        expect(characterMesh(level)).toBe(mesh);
      });
    });
  }

  it("draws one character for every level: the layer gives rank by size", () => {
    const sizes = SWARM_LEVELS.map((level) => {
      const { min, max } = bounds(characterMesh(level));
      return [max[0] - min[0], max[1] - min[1], max[2] - min[2]].map((v) => v.toFixed(3)).join();
    });
    expect(new Set(sizes).size).toBe(1);
    // A dome wider than it is deep, about nine tenths of the height across.
    const { min, max } = bounds(characterMesh("regional"));
    expect(max[0] - min[0]).toBeGreaterThan(0.85);
    expect(max[0] - min[0]).toBeLessThan(0.95);
    expect(max[1] - min[1]).toBeLessThan(max[0] - min[0]);
  });
});

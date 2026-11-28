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

      it("keeps colors within 0..1 and looks down +Y", () => {
        for (const value of mesh.colors) {
          expect(value).toBeGreaterThanOrEqual(0);
          expect(value).toBeLessThanOrEqual(1);
        }
        // The dark face plate is on the front of the model.
        let plateY = 0;
        let plateVertices = 0;
        for (let i = 0; i < mesh.colors.length; i += 3) {
          if (mesh.colors[i] < 0.2) {
            plateY += mesh.positions[i + 1];
            plateVertices++;
          }
        }
        expect(plateVertices).toBeGreaterThan(0);
        expect(plateY / plateVertices).toBeGreaterThan(0.1);
      });
    });
  }

  it("draws a visible rank: higher levels are broader", () => {
    const width = (level: (typeof SWARM_LEVELS)[number]) => {
      const { min, max } = bounds(characterMesh(level));
      return max[0] - min[0];
    };
    expect(width("rota")).toBeGreaterThan(width("linha"));
    expect(new Set(SWARM_LEVELS.map((level) => characterMesh(level).positions.length)).size).toBe(
      4,
    );
  });
});

import { describe, expect, it } from "vitest";
import type { VehicleMode } from "@/lib/traffic/types";
import { bounds, type MapMesh, volume } from "./mesh-kit";
import { VEHICLE_SIZE, vehicleMesh } from "./vehicle-meshes";

const MODES: VehicleMode[] = ["onibus", "brt", "metro"];
const triangles = (mesh: MapMesh) => mesh.positions.length / 9;

/**
 * How lopsided a mesh is front to back: the first moment along y of its surface, weighted once by
 * how light each triangle is and once by how dark. Area times centroid is the exact integral of y
 * over a triangle, so the number does not depend on how faces were split into triangles: a mesh
 * that is its own mirror image in y scores zero. Normalized by area times half the length.
 */
function frontBackAsymmetry(mesh: MapMesh) {
  const p = mesh.positions;
  const c = mesh.colors;
  let light = 0;
  let dark = 0;
  let total = 0;
  let reach = 0;
  for (let i = 0; i < p.length; i += 9) {
    const ux = p[i + 3] - p[i];
    const uy = p[i + 4] - p[i + 1];
    const uz = p[i + 5] - p[i + 2];
    const vx = p[i + 6] - p[i];
    const vy = p[i + 7] - p[i + 1];
    const vz = p[i + 8] - p[i + 2];
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    const y = (p[i + 1] + p[i + 4] + p[i + 7]) / 3;
    const luminance = (c[i] + c[i + 1] + c[i + 2]) / 3;
    light += area * luminance * y;
    dark += area * (1 - luminance) * y;
    total += area;
    reach = Math.max(reach, Math.abs(p[i + 1]), Math.abs(p[i + 4]), Math.abs(p[i + 7]));
  }
  return (Math.abs(light) + Math.abs(dark)) / (total * reach);
}

describe("vehicle meshes", () => {
  it.each(MODES)("%s fills its real size, centered, wheels on the ground", (mode) => {
    const [width, length, height] = VEHICLE_SIZE[mode];
    const { min, max } = bounds(vehicleMesh(mode));
    expect(Math.abs(max[0] - min[0] - width) / width).toBeLessThan(0.05);
    expect(Math.abs(max[1] - min[1] - length) / length).toBeLessThan(0.05);
    expect(Math.abs(max[2] - min[2] - height) / height).toBeLessThan(0.05);
    expect(Math.abs(max[0] + min[0]) / 2).toBeLessThan(0.05);
    expect(Math.abs(max[1] + min[1]) / 2).toBeLessThan(0.05);
    expect(min[2]).toBeCloseTo(0, 4);
  });

  it.each(MODES)("%s stays within the triangle budget, closed and outward", (mode) => {
    const mesh = vehicleMesh(mode);
    expect(triangles(mesh)).toBeLessThanOrEqual(700);
    expect(mesh.normals.length).toBe(mesh.positions.length);
    expect(mesh.colors.length).toBe(mesh.positions.length);
    expect(volume(mesh)).toBeGreaterThan(0);
  });

  it.each(MODES)("%s has every color between 0 and 1", (mode) => {
    for (const value of vehicleMesh(mode).colors) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
  });

  it("tells a bus's front from its back, and not a metro car's", () => {
    expect(frontBackAsymmetry(vehicleMesh("onibus"))).toBeGreaterThan(0.003);
    expect(frontBackAsymmetry(vehicleMesh("brt"))).toBeGreaterThan(0.003);
    expect(frontBackAsymmetry(vehicleMesh("metro"))).toBeLessThan(1e-4);
  });

  it("builds each mesh once", () => {
    for (const mode of MODES) expect(vehicleMesh(mode)).toBe(vehicleMesh(mode));
    expect(vehicleMesh("brt")).not.toBe(vehicleMesh("onibus"));
  });
});

// Printed by the test run, handy while modelling.
describe("vehicle mesh stats", () => {
  it("logs size, triangles and asymmetry", () => {
    for (const mode of MODES) {
      const mesh = vehicleMesh(mode);
      const { min, max } = bounds(mesh);
      console.info(
        mode,
        triangles(mesh),
        min.map((v) => v.toFixed(3)).join(","),
        max.map((v) => v.toFixed(3)).join(","),
        volume(mesh).toFixed(1),
        frontBackAsymmetry(mesh).toExponential(2),
      );
    }
  });
});

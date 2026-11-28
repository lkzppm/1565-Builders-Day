"use client";

import {
  AmbientLight,
  COORDINATE_SYSTEM,
  Deck,
  DirectionalLight,
  LightingEffect,
  OrbitView,
  type OrbitViewState,
} from "@deck.gl/core";
import { SimpleMeshLayer } from "@deck.gl/mesh-layers";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { useEffect, useMemo, useRef, useState } from "react";
import { characterMesh } from "@/components/map/models/character-meshes";
import { bounds, cylinder, type MapMesh, toDeckMesh } from "@/components/map/models/mesh-kit";
import { VEHICLE_SIZE, vehicleMesh } from "@/components/map/models/vehicle-meshes";
import { type Rgb, readTokens } from "@/components/map/read-tokens";
import { SWARM_LEVELS, type SwarmLevel } from "@/lib/swarm/types";
import type { VehicleMode } from "@/lib/traffic/types";

// A turntable for the meshes the live map instances: each model in its own small deck.gl canvas,
// lit and tinted the way the map does it (albedo times a theme token), so a model can be judged
// before it is multiplied by 1,700 on the map.

const TINTS = {
  accent: { label: "Destaque", token: "var(--accent)" },
  free: { label: "Livre", token: "var(--success)" },
  medium: { label: "Médio", token: "var(--warning)" },
  slow: { label: "Lento", token: "var(--danger)" },
} as const;
type TintId = keyof typeof TINTS;

const TOKENS = {
  accent: TINTS.accent.token,
  free: TINTS.free.token,
  medium: TINTS.medium.token,
  slow: TINTS.slow.token,
  ground: "color-mix(in oklab, var(--fg) 9%, var(--bg-raised))",
} as const;
type Colors = Record<keyof typeof TOKENS, Rgb>;

const VEHICLES: { mode: VehicleMode; name: string }[] = [
  { mode: "onibus", name: "Ônibus urbano" },
  { mode: "brt", name: "BRT articulado" },
  { mode: "metro", name: "Carro de metrô" },
];

const CHARACTERS: Record<SwarmLevel, string> = {
  veiculo: "Agente de veículo",
  linha: "Agente de linha",
  rota: "Agente de rota",
  regional: "Agente regional",
};

// Degrees per second of the turntable: slow enough to read a face before it turns away.
const ORBIT_SPEED = 14;
// Where the camera sits when the orbit is still: front and right side, a little from above.
const RESTING_ANGLE = 35;
const PITCH = 22;

// The map's own lights (deck.gl's defaults when a deck has no LightingEffect), so a model reads
// here as it will there.
const LIGHTING = new LightingEffect({
  ambient: new AmbientLight({ intensity: 1 }),
  key: new DirectionalLight({ intensity: 1, direction: [-1, 3, -1] }),
  fill: new DirectionalLight({ intensity: 0.9, direction: [1, -8, -2.5] }),
});

const meters = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const count = new Intl.NumberFormat("pt-BR");

const triangles = (mesh: MapMesh) => mesh.positions.length / 9;

/** Length x width x height as the caption says it, from the mesh itself rather than a table. */
function extent(mesh: MapMesh) {
  const { min, max } = bounds(mesh);
  return { width: max[0] - min[0], length: max[1] - min[1], height: max[2] - min[2] };
}

/** ?angulo=35 holds every turntable at that angle (0 is the front, 90 the right side). */
function frozenAngle(): number | null {
  const raw = new URLSearchParams(window.location.search).get("angulo");
  if (raw === null || raw.trim() === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function useTokens() {
  const host = useRef<HTMLDivElement>(null);
  const [colors, setColors] = useState<Colors | null>(null);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const read = () => setColors(readTokens(element, TOKENS));
    read();
    // The theme switch rewrites data-theme (and --hue through style) on <html>.
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "style"],
    });
    const scheme = matchMedia("(prefers-color-scheme: light)");
    scheme.addEventListener("change", read);
    return () => {
      observer.disconnect();
      scheme.removeEventListener("change", read);
    };
  }, []);
  return { host, colors };
}

type Turntable = {
  mesh: MapMesh;
  tint: Rgb;
  ground: Rgb;
};

function MeshCanvas({ mesh, tint, ground, label }: Turntable & { label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const deck = useRef<Deck<OrbitView> | null>(null);
  const deckMesh = useMemo(() => toDeckMesh(mesh), [mesh]);
  const size = useMemo(() => extent(mesh), [mesh]);
  const groundMesh = useMemo(() => {
    const radius = Math.hypot(size.length, size.width) * 0.56;
    return toDeckMesh(cylinder(radius, 0.02, { segments: 48, at: [0, 0, -0.012] }));
  }, [size]);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const diagonal = Math.hypot(size.length, size.width);
    let zoom = 0;
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      const pitch = (PITCH * Math.PI) / 180;
      const tall = diagonal * Math.sin(pitch) + size.height * Math.cos(pitch);
      zoom = Math.log2(Math.max(1e-3, Math.min((width * 0.86) / diagonal, (height * 0.72) / tall)));
    };
    measure();
    const instance = new Deck<OrbitView>({
      canvas: element,
      views: new OrbitView({ orbitAxis: "Z", fovy: 28 }),
      controller: false,
      getCursor: () => "default",
      effects: [LIGHTING],
      layers: [],
    });
    deck.current = instance;

    const frozen = frozenAngle();
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    let visible = true;
    let frame = 0;
    const draw = (now: number) => {
      const moving = frozen === null && !reduce.matches;
      const angle = frozen ?? (moving ? RESTING_ANGLE + (now / 1000) * ORBIT_SPEED : RESTING_ANGLE);
      const viewState: OrbitViewState = {
        target: [0, 0, size.height * 0.42],
        zoom,
        rotationX: PITCH,
        // The camera starts behind a +Y-forward model: 180 turns it to face the front, and a
        // growing orbit walks it around to the model's right (+X).
        rotationOrbit: 180 + angle,
      };
      instance.setProps({ viewState });
      frame = moving && visible ? requestAnimationFrame(draw) : 0;
    };
    const restart = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(draw);
    };
    const resize = new ResizeObserver(() => {
      measure();
      restart();
    });
    resize.observe(element);
    // Seven canvases spin at once: the ones scrolled away rest.
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) restart();
    });
    seen.observe(element);
    reduce.addEventListener("change", restart);
    restart();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      seen.disconnect();
      reduce.removeEventListener("change", restart);
      instance.finalize();
      deck.current = null;
    };
  }, [size]);

  useEffect(() => {
    deck.current?.setProps({
      layers: [
        new SimpleMeshLayer({
          id: "ground",
          data: [0],
          mesh: groundMesh,
          coordinateSystem: COORDINATE_SYSTEM.CARTESIAN,
          getPosition: () => [0, 0, 0],
          getColor: ground,
          // Ambient only: the ground keeps its token color instead of being shaded like a model.
          material: { ambient: 1, diffuse: 0, shininess: 1, specularColor: [0, 0, 0] },
        }),
        new SimpleMeshLayer({
          id: "model",
          data: [0],
          mesh: deckMesh,
          coordinateSystem: COORDINATE_SYSTEM.CARTESIAN,
          getPosition: () => [0, 0, 0],
          getColor: tint,
          updateTriggers: { getColor: tint.join() },
        }),
      ],
    });
  }, [deckMesh, groundMesh, tint, ground]);

  // deck.gl pins its canvas with position: absolute and a 100% size, so the wrapper is the box.
  return (
    <div className="relative size-full">
      <canvas ref={canvas} aria-label={label} role="img" />
    </div>
  );
}

function Caption({ name, mesh, unit }: { name: string; mesh: MapMesh; unit: string }) {
  const { width, length, height } = extent(mesh);
  return (
    <figcaption className="flex flex-col gap-0.5 px-4 pt-3 pb-4">
      <span className="font-medium">{name}</span>
      <span className="text-muted text-sm tabular-nums">
        {meters.format(length)} × {meters.format(width)} × {meters.format(height)} {unit} ·{" "}
        {count.format(triangles(mesh))} triângulos
      </span>
    </figcaption>
  );
}

function MapScale({ tint }: { tint: Rgb }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const deck = useRef<Deck<OrbitView> | null>(null);
  const meshes = useMemo(
    () => Object.fromEntries(VEHICLES.map(({ mode }) => [mode, toDeckMesh(vehicleMesh(mode))])),
    [],
  );

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    // One meter is 40 / 12 px, so the city bus is 40 px long on the first row; the second row is
    // half that, the size of most vehicles on the map at city zoom.
    const instance = new Deck<OrbitView>({
      canvas: element,
      views: new OrbitView({ orbitAxis: "Z", orthographic: true }),
      controller: false,
      getCursor: () => "default",
      effects: [LIGHTING],
      viewState: {
        target: [26, -9, 0],
        zoom: Math.log2(40 / VEHICLE_SIZE.onibus[1]),
        rotationX: 50,
        rotationOrbit: 0,
      },
      layers: [],
    });
    deck.current = instance;
    return () => {
      instance.finalize();
      deck.current = null;
    };
  }, []);

  useEffect(() => {
    // A heading like a street's, and a metro train of three cars to check that the flat ends
    // chain into one train.
    const bearing = 62;
    const yaw = -bearing;
    const forward: [number, number] = [
      Math.sin((bearing * Math.PI) / 180),
      Math.cos((bearing * Math.PI) / 180),
    ];
    type Item = { position: [number, number, number]; scale: number };
    const row = (x: number, y: number, scale: number, cars = 1): Item[] =>
      Array.from({ length: cars }, (_, k) => {
        const along = (k - (cars - 1) / 2) * (VEHICLE_SIZE.metro[1] + 0.8) * scale;
        return {
          position: [x + forward[0] * along, y + forward[1] * along, 0],
          scale,
        };
      });
    const items: Record<VehicleMode, Item[]> = {
      onibus: [...row(0, 0, 1), ...row(0, -20, 0.5)],
      brt: [...row(22, 0, 1), ...row(22, -20, 0.5)],
      metro: [...row(56, 0, 1, 3), ...row(56, -20, 0.5, 3)],
    };
    deck.current?.setProps({
      layers: VEHICLES.map(
        ({ mode }) =>
          new SimpleMeshLayer<Item>({
            id: mode,
            data: items[mode],
            mesh: meshes[mode],
            coordinateSystem: COORDINATE_SYSTEM.CARTESIAN,
            getPosition: (item) => item.position,
            getScale: (item) => [item.scale, item.scale, item.scale],
            getOrientation: [0, yaw, 0],
            getColor: tint,
            updateTriggers: { getColor: tint.join() },
          }),
      ),
    });
  }, [meshes, tint]);

  return (
    <div
      // The map's own ground, so contrast here is contrast there.
      className="relative h-56 overflow-hidden rounded-[var(--radius)] border border-line bg-sunken"
    >
      <canvas
        ref={canvas}
        role="img"
        aria-label="Ônibus, BRT e um trem de três carros de metrô no tamanho em que aparecem no mapa"
      />
    </div>
  );
}

export function MeshPreview() {
  const { host, colors } = useTokens();
  const [tintId, setTintId] = useState<TintId>("accent");
  const vehicles = useMemo(
    () => VEHICLES.map((vehicle) => ({ ...vehicle, mesh: vehicleMesh(vehicle.mode) })),
    [],
  );
  const characters = useMemo(
    () =>
      SWARM_LEVELS.map((level) => ({ level, name: CHARACTERS[level], mesh: characterMesh(level) })),
    [],
  );
  const tint = colors?.[tintId];

  return (
    <div ref={host} className="flex flex-col gap-12">
      <Field className="flex max-w-md flex-col gap-2">
        <FieldLabel>Cor da instância</FieldLabel>
        <SegmentedControl
          value={tintId}
          onValueChange={(next) => next !== null && setTintId(String(next) as TintId)}
        >
          <SegmentedControlIndicator />
          {(Object.keys(TINTS) as TintId[]).map((id) => (
            <SegmentedControlItem key={id} value={id}>
              {TINTS[id].label}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
      </Field>

      <section aria-labelledby="modelos-veiculos" className="flex flex-col gap-4">
        <h2 id="modelos-veiculos" className="font-semibold text-xl tracking-tight">
          Veículos
        </h2>
        <div className="grid gap-4 lg:grid-cols-3">
          {vehicles.map(({ mode, name, mesh }) => (
            <figure key={mode} className="card overflow-hidden">
              <div className="aspect-[4/3] bg-sunken">
                {tint && colors && (
                  <MeshCanvas
                    mesh={mesh}
                    tint={tint}
                    ground={colors.ground}
                    label={`Modelo 3D: ${name}`}
                  />
                )}
              </div>
              <Caption name={name} mesh={mesh} unit="m" />
            </figure>
          ))}
        </div>
      </section>

      <section aria-labelledby="modelos-mapa" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="modelos-mapa" className="font-semibold text-xl tracking-tight">
            No tamanho do mapa
          </h2>
          <p className="text-muted text-sm">
            Em cima, o ônibus com 40 px de comprimento; embaixo, com 20 px, o tamanho da maioria dos
            veículos com a cidade inteira na tela.
          </p>
        </div>
        {tint && <MapScale tint={tint} />}
      </section>

      <section aria-labelledby="modelos-agentes" className="flex flex-col gap-4">
        <h2 id="modelos-agentes" className="font-semibold text-xl tracking-tight">
          Agentes
        </h2>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {characters.map(({ level, name, mesh }) => (
            <figure key={level} className="card overflow-hidden">
              <div className="aspect-square bg-sunken">
                {tint && colors && (
                  <MeshCanvas
                    mesh={mesh}
                    tint={tint}
                    ground={colors.ground}
                    label={`Modelo 3D: ${name}`}
                  />
                )}
              </div>
              <Caption name={name} mesh={mesh} unit="un." />
            </figure>
          ))}
        </div>
      </section>
    </div>
  );
}

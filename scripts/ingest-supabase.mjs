// Loads RioWay's real data into Supabase and writes the bundled fallback copy.
//
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
//     node scripts/ingest-supabase.mjs <path to builders-day-rio/mobilidade>
//
// Sources:
// - data.rio, the Prefeitura's open data portal (https://datariov2-pcrj.hub.arcgis.com), read
//   through its ArcGIS REST services: Censo 2022 by bairro, SPPO bus stops, regular bus
//   itineraries, SPPO garages.
// - the organizers' repo (github.com/jucmaluco/builders-day-rio, mobilidade/historico): SMTR GPS
//   of the whole network on Saturday 2026-11-21, 13:00Z to 14:29Z.
//
// What goes in (supabase/migrations): bairros, paradas, servicos_onibus, garagens, oferta_bairro
// (stops, lines and observed fleet per bairro) and replay_frames (the GPS cut into 20 s frames for
// the Civil view's simulation). The same per-bairro rows are written to lib/alocacao/bairros.json,
// which /api/alocacao serves when Supabase is not configured.
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { createInterface } from "node:readline";

const PGEO = "https://pgeo3.rio.rj.gov.br/arcgis/rest/services";
const LAYERS = {
  censo: PGEO + "/Hosted/Mapa_Rio_Camada_do_Censo/FeatureServer/0",
  paradas: PGEO + "/Hosted/Rede_%C3%94nibus_SPPO_2_visualiza%C3%A7%C3%A3o/FeatureServer/0",
  servicos: PGEO + "/Hosted/Rede_%C3%94nibus_SPPO_visualiza%C3%A7%C3%A3o/FeatureServer/1",
  garagens:
    "https://services1.arcgis.com/OlP4dGNtIcnD3RYf/arcgis/rest/services/Garagens_SPPO/FeatureServer/0",
};
const GPS_FILE = "historico/gps-2026-11-21.jsonl.xz";
const WINDOW = "2026-11-21T13:00Z/2026-11-21T14:30Z";
// The replay: 30 minutes, one frame every 20 s.
const REPLAY_FROM = Date.parse("2026-11-21T13:30:00Z") / 1000;
const REPLAY_FRAMES = 90;
const FRAME_S = 20;
// A fix older than this at the frame's instant is not shown.
const MAX_AGE_S = 120;
const RIO = { west: -43.8, east: -43.09, south: -23.09, north: -22.74 };

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const mobilidade = process.argv[2];
const dryRun = process.argv.includes("--dry-run");
if (!mobilidade || (!dryRun && (!SUPABASE_URL || !SERVICE_KEY))) {
  console.error(
    "usage: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/ingest-supabase.mjs <mobilidade dir> [--dry-run]",
  );
  process.exit(1);
}

// ---------- geometry ----------
const COS = Math.cos((22.9 * Math.PI) / 180);
const toX = (lng) => lng * 111_320 * COS;
const toY = (lat) => lat * 110_574;
const meters = (aLng, aLat, bLng, bLat) => Math.hypot(toX(aLng) - toX(bLng), toY(aLat) - toY(bLat));

/** Douglas-Peucker on [lng, lat] points, tolerance in degrees. */
function simplify(points, tolerance) {
  if (points.length < 5) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = points[a];
    const [bx, by] = points[b];
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    let worst = 0;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      // A ring whose ends meet has no baseline: measure from the end point instead.
      const d =
        len < 1e-9
          ? Math.hypot(points[i][0] - ax, points[i][1] - ay)
          : Math.abs(dy * (points[i][0] - ax) - dx * (points[i][1] - ay)) / len;
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (worst > tolerance && at > 0) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Signed area in km2 and centroid of a ring of [lng, lat]. */
function ringArea(ring) {
  let area = 0,
    cx = 0,
    cy = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const x0 = toX(ring[j][0]),
      y0 = toY(ring[j][1]);
    const x1 = toX(ring[i][0]),
      y1 = toY(ring[i][1]);
    const cross = x0 * y1 - x1 * y0;
    area += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  area /= 2;
  if (!area) return { km2: 0, lng: ring[0][0], lat: ring[0][1] };
  return {
    km2: Math.abs(area) / 1e6,
    lng: cx / (6 * area) / (111_320 * COS),
    lat: cy / (6 * area) / 110_574,
  };
}

function inRing(ring, lng, lat) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** RioWay's five operational regions: the same cut as regionOf in lib/swarm/build-swarm.ts. */
function regionOf(lat, lng) {
  if (lng < -43.52) return "zona-oeste";
  if (lng < -43.29 && lat < -22.905) return "barra-jacarepagua";
  if (lng < -43.4) return "zona-oeste";
  if ((lat < -22.925 && lng > -43.2) || (lat < -22.945 && lng >= -43.29)) return "zona-sul";
  if (lng >= -43.215 && lat >= -22.925 && lat <= -22.885) return "centro";
  return "zona-norte";
}

// ---------- ArcGIS ----------
async function arcgis(layer, params, pageSize = 1000) {
  const features = [];
  for (let offset = 0; ; offset += pageSize) {
    const query = new URLSearchParams({
      where: "1=1",
      outSR: "4326",
      ...params,
      resultOffset: String(offset),
      resultRecordCount: String(pageSize),
    });
    const response = await fetch(layer + "/query?" + query, {
      signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok) throw new Error(layer + " answered " + response.status);
    const body = await response.json();
    if (body.error) throw new Error(layer + ": " + JSON.stringify(body.error));
    const page = body.features ?? [];
    features.push(...page);
    const more = body.exceededTransferLimit ?? body.properties?.exceededTransferLimit;
    if (!page.length || !more) break;
  }
  return features;
}
/**
 * The pieces of land of a polygon, as open rings. The portal's GeoJSON is not strict: a Polygon's
 * first ring can be a degenerate one with the real outline after it. So every ring is measured,
 * the largest is the main piece, and a ring inside it (a hole) is left out.
 */
/** A ring without repeated neighbors and without the closing point (some come closed twice). */
function openRing(ring) {
  const points = ring.filter(
    (p, i) => i === 0 || p[0] !== ring[i - 1][0] || p[1] !== ring[i - 1][1],
  );
  while (
    points.length > 1 &&
    points[0][0] === points[points.length - 1][0] &&
    points[0][1] === points[points.length - 1][1]
  )
    points.pop();
  return points;
}

function landRings(geometry) {
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  const rings = polygons
    .flat()
    .map(openRing)
    .filter((ring) => ring.length >= 3 && ringArea(ring).km2 > 0);
  const main = rings.reduce((best, ring) =>
    ringArea(ring).km2 > ringArea(best).km2 ? ring : best,
  );
  return rings.filter((ring) => ring === main || !inRing(main, ring[0][0], ring[0][1]));
}

// ---------- Supabase ----------
async function upsert(table, rows, conflict, batch = 500) {
  if (dryRun) return console.log("dry run: " + table + " " + rows.length + " rows");
  for (let i = 0; i < rows.length; i += batch) {
    const response = await fetch(SUPABASE_URL + "/rest/v1/" + table + "?on_conflict=" + conflict, {
      method: "POST",
      headers: {
        apikey: SERVICE_KEY,
        Authorization: "Bearer " + SERVICE_KEY,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify(rows.slice(i, i + batch)),
    });
    if (!response.ok)
      throw new Error(
        table +
          " upsert answered " +
          response.status +
          ": " +
          (await response.text()).slice(0, 300),
      );
  }
  console.log(table + ": " + rows.length + " rows");
}

// ---------- 1. bairros (Censo 2022) ----------
const censo = await arcgis(LAYERS.censo, {
  outFields: "bairro,codbairro,ra,ap,total_de_p,total_de_d,valor_do_r",
  f: "geojson",
  geometryPrecision: "5",
});
const bairros = censo.map((feature) => {
  const p = feature.properties;
  const rings = landRings(feature.geometry);
  const measured = rings.map(ringArea);
  const total = measured.reduce((sum, m) => sum + m.km2, 0);
  const main = measured.reduce((best, m) => (m.km2 > best.km2 ? m : best));
  // Islets under 2% of the bairro are left out of the drawn outline, not of the point test.
  const drawn = rings
    .filter((_, i) => measured[i].km2 >= total * 0.02)
    .map((ring) => simplify(ring, 0.0005));
  return {
    codbairro: Math.round(p.codbairro),
    nome: p.bairro.trim(),
    ra: p.ra?.replace(/^[IVXL]+\s+/, "").trim() || null,
    ap: p.ap?.replace("Área de Planejamento", "AP").trim() || null,
    regiao: regionOf(main.lat, main.lng),
    area_km2: Math.round(total * 100) / 100,
    populacao: Math.round(p.total_de_p ?? 0),
    domicilios: Math.round(p.total_de_d ?? 0),
    renda_media: p.valor_do_r > 0 ? Math.round(p.valor_do_r) : null,
    lng: Math.round(main.lng * 1e5) / 1e5,
    lat: Math.round(main.lat * 1e5) / 1e5,
    contorno: drawn.map((ring) => ring.flat()),
    // For the point tests only, not stored: finer than the drawn outline.
    test: rings.map((ring) => {
      const fine = simplify(ring, 0.00008);
      const lngs = fine.map((q) => q[0]);
      const lats = fine.map((q) => q[1]);
      return {
        ring: fine,
        west: Math.min(...lngs),
        east: Math.max(...lngs),
        south: Math.min(...lats),
        north: Math.max(...lats),
      };
    }),
  };
});
// The layer still draws some older bairros over the ones carved out of them (Bangu over Vila
// Kennedy, Senador Camará over Jabour, Guaratiba over Ilha de Guaratiba), while the census counts
// are disjoint. Smallest first, so the first bairro that holds a point is the right one.
bairros.sort((a, b) => a.area_km2 - b.area_km2);
console.log(
  "censo: " +
    bairros.length +
    " bairros, " +
    bairros.reduce((s, b) => s + b.populacao, 0).toLocaleString("pt-BR") +
    " residents",
);

// A coarse grid of candidate bairros per cell keeps the 1.2 M point tests fast.
const CELL = 0.01;
const grid = new Map();
bairros.forEach((bairro, index) => {
  for (const piece of bairro.test)
    for (let x = Math.floor(piece.west / CELL); x <= Math.floor(piece.east / CELL); x++)
      for (let y = Math.floor(piece.south / CELL); y <= Math.floor(piece.north / CELL); y++) {
        const key = x + ":" + y;
        const list = grid.get(key);
        if (!list) grid.set(key, [index]);
        else if (list[list.length - 1] !== index) list.push(index);
      }
});
/** Index of the bairro holding a point, or -1 (the bay, another city). */
function bairroAt(lng, lat) {
  const candidates = grid.get(Math.floor(lng / CELL) + ":" + Math.floor(lat / CELL));
  if (!candidates) return -1;
  for (const index of candidates)
    for (const piece of bairros[index].test)
      if (
        lng >= piece.west &&
        lng <= piece.east &&
        lat >= piece.south &&
        lat <= piece.north &&
        inRing(piece.ring, lng, lat)
      )
        return index;
  return -1;
}

// ---------- 2. paradas (SPPO stops) ----------
const stops = await arcgis(LAYERS.paradas, {
  outFields: "stop_id,stop_name,stop_lat,stop_lon",
  returnGeometry: "false",
  f: "json",
  orderByFields: "fid",
});
const stopCount = new Array(bairros.length).fill(0);
const paradas = [];
const seenStops = new Set();
for (const { attributes: a } of stops) {
  if (
    !a.stop_id ||
    seenStops.has(a.stop_id) ||
    !Number.isFinite(a.stop_lon) ||
    !Number.isFinite(a.stop_lat)
  )
    continue;
  seenStops.add(a.stop_id);
  const at = bairroAt(a.stop_lon, a.stop_lat);
  if (at >= 0) stopCount[at]++;
  paradas.push({
    stop_id: a.stop_id,
    nome: a.stop_name?.trim() || null,
    lng: a.stop_lon,
    lat: a.stop_lat,
    codbairro: at >= 0 ? bairros[at].codbairro : null,
  });
}
console.log(
  "paradas: " +
    paradas.length +
    " (" +
    paradas.filter((s) => s.codbairro === null).length +
    " outside every bairro)",
);

// ---------- 3. serviços (regular bus itineraries) ----------
const itineraries = await arcgis(LAYERS.servicos, {
  outFields: "fid,servico,destino,direcao,tipo_dia,extensao,consorcio,tipo_rota,descricao",
  f: "geojson",
  geometryPrecision: "5",
});
const linesIn = bairros.map(() => new Set());
const servicos = [];
for (const feature of itineraries) {
  const p = feature.properties;
  if (!p.servico) continue;
  servicos.push({
    id: p.fid,
    servico: String(p.servico).trim(),
    destino: p.destino?.trim() || null,
    direcao: p.direcao ?? null,
    tipo_dia: p.tipo_dia ?? null,
    extensao_m: p.extensao ?? null,
    consorcio: p.consorcio?.trim() || null,
    tipo_rota: p.tipo_rota ?? null,
    descricao: p.descricao?.trim() || null,
  });
  const lines =
    feature.geometry?.type === "LineString"
      ? [feature.geometry.coordinates]
      : (feature.geometry?.coordinates ?? []);
  for (const line of lines)
    for (let i = 0; i < line.length; i++) {
      // A sample every 150 m, so a straight stretch across a small bairro still counts.
      const steps = i
        ? Math.max(
            1,
            Math.ceil(meters(line[i - 1][0], line[i - 1][1], line[i][0], line[i][1]) / 150),
          )
        : 1;
      for (let s = 1; s <= steps; s++) {
        const f = i ? s / steps : 1;
        const lng = i ? line[i - 1][0] + (line[i][0] - line[i - 1][0]) * f : line[0][0];
        const lat = i ? line[i - 1][1] + (line[i][1] - line[i - 1][1]) * f : line[0][1];
        const at = bairroAt(lng, lat);
        if (at >= 0) linesIn[at].add(String(p.servico).trim());
      }
    }
}
console.log(
  "servicos: " +
    servicos.length +
    " itineraries, " +
    new Set(servicos.map((s) => s.servico)).size +
    " lines",
);

// ---------- 4. garagens ----------
const garages = await arcgis(LAYERS.garagens, {
  outFields: "fid,operador,endereco,bairro",
  f: "geojson",
  geometryPrecision: "5",
});
const garagens = garages.map((feature) => {
  const rings = landRings(feature.geometry);
  const main = rings.map(ringArea).reduce((best, m) => (m.km2 > best.km2 ? m : best));
  const p = feature.properties;
  return {
    id: p.fid,
    operador: p.operador?.trim() ?? "",
    endereco: p.endereco?.trim() || null,
    bairro: p.bairro?.trim() || null,
    lng: Math.round(main.lng * 1e5) / 1e5,
    lat: Math.round(main.lat * 1e5) / 1e5,
  };
});
console.log("garagens: " + garagens.length);

// ---------- 5. GPS: observed fleet per bairro and the replay frames ----------
// Per vehicle: parallel arrays of fix time (s), lng, lat, reported speed, and the line on the sign.
const fleet = new Map();
let read = 0,
  dropped = 0;
const xz = spawn("xz", ["-dc", mobilidade + "/" + GPS_FILE], {
  stdio: ["ignore", "pipe", "inherit"],
});
for await (const row of createInterface({
  input: xz.stdout,
  crlfDelay: Number.POSITIVE_INFINITY,
})) {
  if (!row) continue;
  const { minuto_utc, registros } = JSON.parse(row);
  const received = Date.parse(minuto_utc) / 1000;
  for (const r of registros) {
    read++;
    const t = Date.parse(r.datetime) / 1000;
    const lng = r.longitude,
      lat = r.latitude;
    // The organizers' rule: a fix far from the minute it was received has a wrong clock or is a resend.
    if (
      !(t >= received - 600 && t <= received + 120) ||
      !(lng >= RIO.west && lng <= RIO.east && lat >= RIO.south && lat <= RIO.north)
    ) {
      dropped++;
      continue;
    }
    let v = fleet.get(r.id_veiculo);
    if (!v) {
      v = { t: [], lng: [], lat: [], kmh: [], line: [] };
      fleet.set(r.id_veiculo, v);
    }
    v.t.push(t);
    v.lng.push(lng);
    v.lat.push(lat);
    v.kmh.push(typeof r.velocidade === "number" && r.velocidade <= 100 ? r.velocidade : 0);
    v.line.push(r.servico ?? "");
  }
}
for (const v of fleet.values()) {
  const order = v.t
    .map((_, i) => i)
    .sort((a, b) => v.t[a] - v.t[b])
    .filter((i, k, all) => k === 0 || v.t[i] !== v.t[all[k - 1]]);
  for (const key of ["t", "lng", "lat", "kmh", "line"]) v[key] = order.map((i) => v[key][i]);
}
console.log(
  "gps: " +
    read.toLocaleString("pt-BR") +
    " records, " +
    dropped.toLocaleString("pt-BR") +
    " dropped, " +
    fleet.size +
    " vehicles",
);

/** Index of the vehicle's last fix at or before an instant, no older than MAX_AGE_S; -1 with none. */
function fixAt(v, instant) {
  let low = 0,
    high = v.t.length - 1,
    found = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (v.t[mid] <= instant) {
      found = mid;
      low = mid + 1;
    } else high = mid - 1;
  }
  return found >= 0 && instant - v.t[found] <= MAX_AGE_S ? found : -1;
}
/** Speed by displacement over the 20 to 120 s before a fix (km/h), and the bearing of the last 25 m moved. */
function motionAt(v, i) {
  let kmh = v.kmh[i],
    bearing = null;
  for (let k = i - 1; k >= 0 && v.t[i] - v.t[k] <= 300; k--) {
    const moved = meters(v.lng[k], v.lat[k], v.lng[i], v.lat[i]);
    const dt = v.t[i] - v.t[k];
    if (bearing === null && moved >= 25)
      bearing =
        Math.round(
          (Math.atan2(toX(v.lng[i]) - toX(v.lng[k]), toY(v.lat[i]) - toY(v.lat[k])) * 180) /
            Math.PI +
            360,
        ) % 360;
    if (dt >= 20 && dt <= 120) {
      kmh = Math.min(100, (moved / dt) * 3.6);
      if (bearing !== null) break;
    }
    if (dt > 120 && bearing !== null) break;
  }
  return { kmh, bearing };
}

/** True when the vehicle is within 100 m of where it was 5 minutes before the fix. */
function parked(v, i) {
  for (let k = i - 1; k >= 0; k--) {
    if (v.t[i] - v.t[k] < 300) continue;
    return v.t[i] - v.t[k] <= 600 && meters(v.lng[k], v.lat[k], v.lng[i], v.lat[i]) < 100;
  }
  return false;
}

// Observed fleet: one reading a minute over the whole window (the first two fill the buffer).
const start = Date.parse("2026-11-21T13:02:00Z") / 1000;
const end = Date.parse("2026-11-21T14:29:00Z") / 1000;
const inside = bairros.map(() => []);
const speedSum = new Array(bairros.length).fill(0);
const speedN = new Array(bairros.length).fill(0);
for (let minute = start; minute <= end; minute += 60) {
  const count = new Array(bairros.length).fill(0);
  for (const v of fleet.values()) {
    const i = fixAt(v, minute);
    // In service: a line on the sign, and not parked (a bus in a garage keeps sending fixes).
    if (i < 0 || !v.line[i] || parked(v, i)) continue;
    const at = bairroAt(v.lng[i], v.lat[i]);
    if (at < 0) continue;
    count[at]++;
    const { kmh } = motionAt(v, i);
    if (kmh >= 3) {
      speedSum[at] += kmh;
      speedN[at]++;
    }
  }
  for (let at = 0; at < count.length; at++) inside[at].push(count[at]);
}
const oferta = bairros.map((bairro, at) => ({
  codbairro: bairro.codbairro,
  paradas: stopCount[at],
  linhas: linesIn[at].size,
  veiculos_gps: Math.round((inside[at].reduce((s, n) => s + n, 0) / inside[at].length) * 10) / 10,
  veiculos_pico: Math.max(...inside[at]),
  velocidade_kmh: speedN[at] >= 30 ? Math.round((speedSum[at] / speedN[at]) * 10) / 10 : null,
  janela: WINDOW,
}));
console.log(
  "oferta: mean " +
    Math.round(oferta.reduce((s, o) => s + o.veiculos_gps, 0)) +
    " buses in service inside the bairros at once",
);

const frames = [];
for (let seq = 0; seq < REPLAY_FRAMES; seq++) {
  const instant = REPLAY_FROM + seq * FRAME_S;
  const veiculos = [];
  for (const [id, v] of fleet) {
    const i = fixAt(v, instant);
    if (i < 0) continue;
    const { kmh, bearing } = motionAt(v, i);
    veiculos.push([
      id,
      v.line[i],
      Math.round(v.lng[i] * 1e5) / 1e5,
      Math.round(v.lat[i] * 1e5) / 1e5,
      Math.round(kmh),
      bearing,
      Math.round(instant - v.t[i]),
    ]);
  }
  frames.push({ seq, t: instant, veiculos });
}
console.log(
  "replay: " +
    frames.length +
    " frames, about " +
    Math.round(frames.reduce((s, f) => s + f.veiculos.length, 0) / frames.length) +
    " vehicles each",
);

// ---------- write ----------
const stored = bairros.map(({ test, ...row }) => row);
await upsert("bairros", stored, "codbairro", 50);
await upsert("paradas", paradas, "stop_id");
await upsert("servicos_onibus", servicos, "id");
await upsert("garagens", garagens, "id");
await upsert("oferta_bairro", oferta, "codbairro");
await upsert("replay_frames", frames, "seq", 5);

const byCode = new Map(oferta.map((o) => [o.codbairro, o]));
const bundled = {
  janela_gps: WINDOW,
  bairros: stored.map((b) => {
    const { codbairro, janela, ...o } = byCode.get(b.codbairro);
    return { ...b, ...o };
  }),
  garagens,
};
writeFileSync(
  new URL("../lib/alocacao/bairros.json", import.meta.url),
  JSON.stringify(bundled) + "\n",
);
console.log("lib/alocacao/bairros.json written");

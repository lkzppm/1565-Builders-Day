// Turns routes.txt from SMTR's static GTFS into lib/traffic/routes.json (route id -> line number
// and name). Monthly data, so it is committed instead of fetched at runtime:
//   curl -L -o gtfs.zip https://dados.mobilidade.rio/gtfs/schedule && unzip gtfs.zip routes.txt
//   node scripts/build-routes.mjs routes.txt
import { readFileSync, writeFileSync } from "node:fs";

const [header, ...rows] = readFileSync(process.argv[2], "utf8").trim().split(/\r?\n/);
const columns = header.split(",");
const at = (name) => columns.indexOf(name);
const routes = {};
for (const row of rows) {
  // No quoted commas in this file's first four columns.
  const cells = row.split(",");
  routes[cells[at("route_id")]] = [cells[at("route_short_name")], cells[at("route_long_name")]];
}
writeFileSync("lib/traffic/routes.json", `${JSON.stringify(routes)}\n`);
console.log(`${Object.keys(routes).length} routes`);

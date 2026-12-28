// Erzeugt docs/vorschau.png mit echten Tastenbildern in typischen Situationen.
import { writeFileSync } from "node:fs";
import { renderTile } from "../src/tiles.ts";
import { toPng } from "./icons.mjs";

const trip = {
	delay: 135, stop: "Turmstr./Lübecker Str.", atStop: false, departure: 66120, untilDeparture: 80,
	legProgress: 0.55, destination: "Mäckeritzwiesen", stopsLeft: 12, stopsTotal: 30,
};
const game = (changes = {}, clock = 66040) => ({ online: true, clock, trip: { ...trip, ...changes } });
const tiles = [
	["delay", game()],
	["delay", game({ delay: 25 })],
	["delay", game({ delay: -80 })],
	["departure", game()],
	["clock", game()],
	["stop", game()],
	["stop", game({ stop: "S+U Hauptbahnhof", atStop: true, legProgress: 1 })],
	["stop", game({ stop: "Friedrich-Olbricht-Damm/Saatwinkler Damm", legProgress: 0.2 })],
	["departure", game({ untilDeparture: -45 })],
	["destination", game()],
	["delay", game({ delay: 754 }), { format: "minutes" }],
	["delay", game({ delay: 3725 })],
	["destination", game({ stopsLeft: 0, stop: "Mäckeritzwiesen" })],
	["stop", { online: true, clock: 66040 }],
	["delay", { online: false }],
];
const columns = 5, size = 144, gap = 16;
const width = columns * (size + gap) + gap;
const height = Math.ceil(tiles.length / columns) * (size + gap) + gap;
const body = tiles
	.map(([kind, state, settings], i) => {
		const x = gap + (i % columns) * (size + gap);
		const y = gap + Math.floor(i / columns) * (size + gap);
		const svg = renderTile(kind, state, settings).replaceAll('id="b"', `id="b${i}"`).replaceAll("url(#b)", `url(#b${i})`);
		return `<clipPath id="c${i}"><rect x="${x}" y="${y}" width="${size}" height="${size}" rx="18"/></clipPath><g clip-path="url(#c${i})"><g transform="translate(${x} ${y})">${svg}</g></g>`;
	})
	.join("");
const sheet = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#050608"/>${body}</svg>`;
writeFileSync(new URL("../docs/vorschau.png", import.meta.url), toPng(sheet, width * 1.5));

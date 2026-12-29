// Erzeugt docs/vorschau.png mit echten Tastenbildern in typischen Situationen.
import { writeFileSync } from "node:fs";
import { renderTile } from "../src/tiles.ts";
import { toPng } from "./icons.mjs";

const trip = {
	delay: 135, stop: "Turmstr./Lübecker Str.", atStop: false, departure: 66120, untilDeparture: 80,
	legProgress: 0.55, destination: "Mäckeritzwiesen", stopsLeft: 12, stopsTotal: 30,
};
const game = (changes = {}, clock = 66040) => ({ online: true, clock, trip: { ...trip, ...changes } });
const navi = {
	state: "live",
	route: [[0, 0], [0, 62], [4, 72], [14, 76], [130, 80]],
	roads: [[[0, -60], [0, 220]], [[-130, 70], [130, 80]], [[-70, -60], [-78, 220]], [[-75, 20], [0, 16]], [[66, 78], [72, -60]]],
	turn: { direction: "right", metres: 70 },
	stop: { at: [60, 78], metres: 130 },
};
const comfort = (change) => {
	const control = { events: ["Aktion"], ...change };
	const all = (...names) => Object.fromEntries(names.map((name) => [name, control]));
	return {
		online: true,
		controls: { doors: [], kneel: all("toggle", "down", "up", "auto"), ramp: all("toggle", "out", "in"), light: all("toggle", "dim", "bright"), driverlight: control },
	};
};
const controls = (change) => {
	const control = { events: ["Aktion"], ...change };
	const all = Object.fromEntries(["clearance", "parkbrake", "stopbrake", "left", "right", "warning"].map((kind) => [kind, control]));
	return { online: true, controls: { ...all, doors: [control, control, control, control] } };
};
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
	["navi", { ...game(), navi }],
	["speed", { online: true, bus: { speed: 38, limit: 50 } }],
	["speed", { online: true, bus: { speed: 57, limit: 50 } }],
	["request", { online: true, bus: { stopRequest: "none" } }],
	["request", { online: true, bus: { stopRequest: "stop" } }],
	["request", { online: true, bus: { stopRequest: "wheelchair" } }],
	["request", { online: true, bus: { stopRequest: "stop" }, controls: { doors: [] } }],
	["delay", { online: false }],
	["door", controls({ on: true })],
	["door", controls({ on: false }), { door: 2 }],
	["door", controls({ on: true, locked: ["left"], wings: ["right"] })],
	["door", controls({ on: false, locked: ["right"] })],
	["clearance", { online: true, controls: { clearance: { on: true, events: ["Aktion"] }, doors: [] } }],
	["clearance", { online: true, controls: { clearance: { on: true, events: ["Aktion"] }, doors: [{ on: false }, { on: true }] } }],
	["parkbrake", controls({ on: true })],
	["stopbrake", controls({ on: true })],
	["left", controls({ on: true })],
	["right", controls({ on: false })],
	["warning", controls({ on: true })],
	["door", controls({ on: false, events: [] }), { door: 3 }],
	["door", { online: true, controls: { doors: [] } }, { door: 4 }],
	["kneel", comfort({})],
	["kneel", comfort({}), { kneel: "up" }],
	["kneel", comfort({ on: true }), { kneel: "auto" }],
	["ramp", comfort({})],
	["ramp", comfort({}), { ramp: "in" }],
	["light", comfort({ on: true })],
	["light", comfort({ on: false }), { light: "dim" }],
	["light", comfort({ on: true }), { light: "bright" }],
	["driverlight", comfort({ on: true })],
];
const drive = (change) => {
	const control = (extra = {}) => ({ events: ["Aktion"], ...change, ...extra });
	const all = (...names) => Object.fromEntries(names.map((name) => [name, control()]));
	return {
		online: true,
		controls: {
			doors: [],
			headlight: all("cycle", "up", "down"),
			highbeam: all("toggle", "flash"),
			fog: all("front", "rear"),
			wiper: all("cycle", "up", "down"),
			engine: control(),
			gear: all("dn", "d", "n", "r"),
			aircon: control(),
			temperature: all("warmer", "colder"),
			switches: [{ name: "Sun Blind Left", state: "top", label: "Top", actions: ["WindowShadeSideDown", "WindowShadeSideUp"] }, { name: "Retarder", state: "on", label: "On", actions: ["RetarderOn"] }],
		},
	};
};
tiles.push(
	["headlight", drive({ on: true, word: "Abblend" })],
	["headlight", drive({ on: false, word: "Aus" })],
	["headlight", drive({ on: true, word: "Stand" })],
	["headlight", drive({ on: true, word: "Nebel" })],
	["highbeam", drive({ on: true })],
	["highbeam", drive({ on: false }), { highbeam: "flash" }],
	["fog", drive({ on: true })],
	["fog", drive({ on: false }), { fog: "rear" }],
	["wiper", drive({ on: true, word: "Intervall" })],
	["wiper", drive({ on: false, word: "Aus" })],
	["engine", drive({ on: true, word: "läuft" })],
	["engine", drive({ on: false, word: "aus" })],
	["gear", drive({ on: true, word: "D", next: "N" })],
	["gear", drive({ on: false, word: "N", next: "R" })],
	["gear", drive({ on: false, word: "R", next: "N" })],
	["gear", drive({ on: false, word: "D" }), { gear: "r" }],
	["aircon", drive({ on: true })],
	["temperature", drive({ word: "22,0°" })],
	["temperature", drive({}), { temperature: "colder" }],
	["custom", drive({}), { button: "Retarder" }],
	["custom", drive({}), { button: "Sun Blind Left", label: "Sonnenblende" }],
	["custom", drive({}), {}],
	["fuel", { online: true, bus: { fuel: { share: 0.82, electric: true, low: false } } }],
	["fuel", { online: true, bus: { fuel: { share: 0.08, electric: false, low: true } } }],
	["passengers", { online: true, bus: { seats: { taken: 7, total: 37 } } }],
);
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

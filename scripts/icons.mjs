// Zeichnet Plugin-, Kategorie- und Aktionssymbole.
import { Resvg } from "@resvg/resvg-js";
import { mkdirSync, writeFileSync } from "node:fs";
import { COLOR, TILES, renderTile } from "../src/tiles.ts";

const wrap = (body, size = 24) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" fill="none">${body}</svg>`;
export const toPng = (svg, width) => new Resvg(svg, { fitTo: { mode: "width", value: width } }).render().asPng();

/** Pluginsymbol: ein Lenkrad, dessen Nabe die Front eines Busses ist. */
const PLUGIN =
	`<rect width="128" height="128" rx="28" fill="${COLOR.background}"/>` +
	`<path d="M16 68H34M94 68H112M64 94V112" stroke="${COLOR.route}" stroke-width="11"/>` +
	`<circle cx="64" cy="64" r="49" stroke="${COLOR.route}" stroke-width="11"/>` +
	`<path d="M45 84h10v8a4 4 0 0 1-4 4h-2a4 4 0 0 1-4-4zM73 84h10v8a4 4 0 0 1-4 4h-2a4 4 0 0 1-4-4z" fill="${COLOR.value}"/>` +
	`<rect x="39" y="35" width="50" height="55" rx="10" fill="${COLOR.value}"/>` +
	`<rect x="45" y="48" width="38" height="23" rx="4" fill="${COLOR.background}"/>` +
	`<rect x="53" y="39.5" width="22" height="4.5" rx="2.2" fill="${COLOR.background}"/>` +
	`<circle cx="49.5" cy="80" r="4" fill="${COLOR.route}"/><circle cx="78.5" cy="80" r="4" fill="${COLOR.route}"/>`;

/** Dasselbe Motiv einfarbig und vereinfacht; die Scheibe ist ausgespart. */
const CATEGORY =
	`<circle cx="12" cy="12" r="10" stroke="#fff" stroke-width="2"/><path d="M2 12.5H5.5M18.5 12.5H22" stroke="#fff" stroke-width="2"/>` +
	`<path fill="#fff" fill-rule="evenodd" d="M9 6h6a2 2 0 0 1 2 2v8a1 1 0 0 1-1 1v1h-2v-1h-4v1H8v-1a1 1 0 0 1-1-1V8a2 2 0 0 1 2-2zM8.5 8.5v4h7v-4z"/>`;

const stroke = (d) => `<path d="${d}" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
const ACTIONS = {
	delay: stroke("M3 17h18M12 13v8") + `<circle cx="17" cy="17" r="2.6" fill="#fff"/>` + stroke("M14 7h6M17 4v6M4 7h6"),
	stop: stroke("M3 12h11") + `<circle cx="18" cy="12" r="3" stroke="#fff" stroke-width="2"/><circle cx="8" cy="12" r="2.6" fill="#fff"/>`,
	departure: stroke("M3 19h18M5 11h13M13 6l5 5-5 5"),
	clock: `<circle cx="12" cy="12" r="8.5" stroke="#fff" stroke-width="2"/>` + stroke("M12 7v5l3.5 2"),
	destination: stroke("M7 21V4M7 5h11l-3 3.5 3 3.5H7"),
	navi: stroke("M12 3l7 17-7-4-7 4z"),
	speed: stroke("M4.5 18a9 9 0 1 1 15 0M12 13.5l4-4.5"),
	request: `<circle cx="12" cy="12" r="8.5" stroke="#fff" stroke-width="2"/><circle cx="12" cy="12" r="3.5" fill="#fff"/>`,
	door: stroke("M5 21V3h14v18M12 3v18"),
	clearance: stroke("M5 21V3h14v18M8.5 12.5l2.5 2.5 4.5-5.5"),
	parkbrake: `<circle cx="12" cy="12" r="6.5" stroke="#fff" stroke-width="2"/>` + stroke("M4 6q-4 6 0 12M20 6q4 6 0 12M10.5 15V9h2a1.8 1.8 0 010 3.6h-2"),
	stopbrake: `<circle cx="12" cy="12" r="6.5" stroke="#fff" stroke-width="2"/>` + stroke("M4 6q-4 6 0 12M20 6q4 6 0 12M10 9v6M14 9v6M10 12h4"),
	left: stroke("M3 12l8-7v4h10v6H11v4z"),
	right: stroke("M21 12l-8-7v4H3v6h10v4z"),
	warning: stroke("M12 4l9 16H3zM12 10v4M12 17v.1"),
	kneel: stroke("M3 7h11v9H3zM3 11h11M19 6v11M16.5 14.5L19 17l2.5-2.5M6 19v.1M11 19v.1"),
	ramp: stroke("M4 20V4h6v11l11 5H4"),
	light: stroke("M12 4v3M5 14a7 6 0 0114 0zM12 17v3M7 17l-2 2M17 17l2 2"),
	driverlight: `<circle cx="12" cy="15" r="6" stroke="#fff" stroke-width="2"/>` + stroke("M6 15h12M12 15v6M12 3v3M6 5l2 2M18 5l-2 2"),
};

export function writeIcons(directory) {
	mkdirSync(directory, { recursive: true });
	const save = (name, data) => writeFileSync(`${directory}/${name}`, data);
	const plugin = wrap(PLUGIN, 128);
	save("plugin.png", toPng(plugin, 256));
	save("plugin@2x.png", toPng(plugin, 512));
	save("category.svg", wrap(CATEGORY));
	for (const kind of Object.keys(TILES)) {
		save(`${kind}.svg`, wrap(ACTIONS[kind]));
		save(`${kind}-key.svg`, renderTile(kind, { online: false }));
	}
}

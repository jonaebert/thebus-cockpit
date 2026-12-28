// Zeichnet Plugin-, Kategorie- und Aktionssymbole.
import { Resvg } from "@resvg/resvg-js";
import { mkdirSync, writeFileSync } from "node:fs";
import { COLOR, TILES, renderTile } from "../src/tiles.ts";

const wrap = (body, size = 24) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" fill="none">${body}</svg>`;
export const toPng = (svg, width) => new Resvg(svg, { fitTo: { mode: "width", value: width } }).render().asPng();

/** Lenkrad: außen der Kranz, innen drei Speichen und die Nabe. */
const wheel = (rim, spokes, width) =>
	`<path d="M3 12H21M12 12V21" stroke="${spokes}" stroke-width="${width}" stroke-linecap="round"/>` +
	`<circle cx="12" cy="12" r="9.4" stroke="${rim}" stroke-width="${width}"/>` +
	`<circle cx="12" cy="12" r="3.6" fill="${spokes}"/>`;

const stroke = (d) => `<path d="${d}" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
const ACTIONS = {
	delay: stroke("M3 17h18M12 13v8") + `<circle cx="17" cy="17" r="2.6" fill="#fff"/>` + stroke("M14 7h6M17 4v6M4 7h6"),
	stop: stroke("M3 12h11") + `<circle cx="18" cy="12" r="3" stroke="#fff" stroke-width="2"/><circle cx="8" cy="12" r="2.6" fill="#fff"/>`,
	departure: stroke("M3 19h18M5 11h13M13 6l5 5-5 5"),
	clock: `<circle cx="12" cy="12" r="8.5" stroke="#fff" stroke-width="2"/>` + stroke("M12 7v5l3.5 2"),
	destination: stroke("M7 21V4M7 5h11l-3 3.5 3 3.5H7"),
	navi: stroke("M12 3l7 17-7-4-7 4z"),
};

export function writeIcons(directory) {
	mkdirSync(directory, { recursive: true });
	const save = (name, data) => writeFileSync(`${directory}/${name}`, data);
	const plugin = wrap(
		`<rect width="32" height="32" rx="7" fill="${COLOR.background}"/><g transform="translate(2.2 2.2) scale(1.15)">${wheel(COLOR.route, COLOR.value, 2.4)}</g>`,
		32,
	);
	save("plugin.png", toPng(plugin, 256));
	save("plugin@2x.png", toPng(plugin, 512));
	save("category.svg", wrap(wheel("#fff", "#fff", 2.2)));
	for (const kind of Object.keys(TILES)) {
		save(`${kind}.svg`, wrap(ACTIONS[kind]));
		save(`${kind}-key.svg`, renderTile(kind, { online: false }));
	}
}

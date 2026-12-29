// Der Touchstreifen über den Drehreglern des Stream Deck +: je Regler ein Feld von 200 × 100.
import type { DelayAt } from "./address.ts";
import type { Dial, DialKind } from "./controls.ts";
import type { Connection } from "./telemetry.ts";
import { drawText, fitBlock, fitLine, measure } from "./text.ts";
import { COLOR, formatDelay, formatSpan, headlightArt, NAVI_MESSAGES, naviParts, punctuality, TILES, tooFast, waiting, wiperArt, type TileSettings } from "./tiles.ts";

/** Die Anzeigen, zwischen denen die Fahrtanzeige wechselt. */
export const VIEWS = ["stop", "navi", "speed"] as const;
export type View = (typeof VIEWS)[number];
export type StripKind = "dash" | DialKind;

export interface StripSettings extends TileSettings {
	view?: string;
}

export const viewOf = ({ view }: StripSettings): View => VIEWS.find((known) => known === view) ?? VIEWS[0];

const LEFT = 12;
const RIGHT = 188;
const WIDTH = RIGHT - LEFT;
const BAR_Y = 87;

const frame = (body: string) =>
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" width="200" height="100" fill="none">` +
	`<defs><linearGradient id="b" x2="0" y2="1"><stop stop-color="${COLOR.backgroundTop}"/><stop offset="1" stop-color="${COLOR.background}"/></linearGradient></defs>` +
	`<rect width="200" height="100" fill="url(#b)"/>${body}</svg>`;

/** Beschriftung links, Zusatzwert rechts. */
function header(title: string, color: string = COLOR.label, extra = "", extraColor: string = COLOR.label): string {
	const space = extra ? WIDTH - measure(extra, "text", 20) - 8 : WIDTH;
	return (
		drawText(title, LEFT, 24, { face: "text", size: fitLine(title, "text", space, 20), fill: color }) +
		(extra ? drawText(extra, RIGHT, 24, { face: "text", size: 20, fill: extraColor, align: "right" }) : "")
	);
}

const value = (text: string, color: string, width = WIDTH, size = 44) => {
	const fitted = fitLine(text, "display", width, size);
	return drawText(text, LEFT, 54 + fitted * 0.35, { face: "display", size: fitted, fill: color });
};

const line = (from: number, to: number, color: string, dash = "") =>
	`<path d="M${from.toFixed(1)} ${BAR_Y}H${to.toFixed(1)}" stroke="${color}" stroke-width="7" stroke-linecap="round"${dash && ` stroke-dasharray="${dash}"`}/>`;

const START = LEFT + 3.5;
const END = RIGHT - 3.5;
const progress = (share: number, color: string) => {
	const x = START + (END - START) * Math.min(1, Math.max(0, share));
	return line(START, END, COLOR.track) + (share > 0 ? line(START, x, color) : "");
};

/** Ein Abschnitt je Stufe, die erreichten in Farbe. */
function steps(level: number, top: number, color: string): string {
	const width = (END - START + 12) / top;
	return Array.from({ length: top }, (_, i) => line(START + i * width, START + (i + 1) * width - 12, i < level ? color : COLOR.track)).join("");
}

const message = (title: string, text: string) =>
	frame(header(title, COLOR.muted) + value(text, COLOR.muted, WIDTH, 28) + line(START, END, COLOR.track, "0.1 13.61"));

/** Das Zeichen der Taste, verkleinert an den rechten Rand. */
const art = (symbol: string) => `<g transform="translate(158 54) scale(.85) translate(-72 -66)">${symbol}</g>`;

function dialStrip(kind: DialKind, dial: Dial, connection: Connection & { online: true }): string {
	const { controls } = connection;
	if (kind === "temperature") {
		const ac = controls?.aircon;
		const on = ac?.on === true;
		const degrees = dial.word ? Number(dial.word.replace(",", ".").replace("°", "")) : undefined;
		return frame(
			header(TILES.temperature, COLOR.label, ac?.on === undefined ? "" : on ? "Klima an" : "Klima aus", on ? COLOR.early : COLOR.muted) +
				(dial.word ? value(dial.word, COLOR.value) : value("Keine Gradzahl", COLOR.muted, WIDTH, 26)) +
				// Die Strecke reicht von 15 bis 30 Grad.
				(degrees === undefined ? line(START, END, COLOR.track) : progress((degrees - 15) / 15, on ? COLOR.early : COLOR.muted)),
		);
	}
	const on = dial.level !== undefined ? dial.level > 0 : controls?.[kind]?.[kind === "wiper" ? "up" : "cycle"]?.on === true;
	const color = on ? (kind === "wiper" ? COLOR.early : COLOR.onTime) : COLOR.muted;
	const high = kind === "headlight" && controls?.highbeam?.toggle?.on === true;
	const symbol = kind === "wiper" ? wiperArt(dial.word, color) : headlightArt(dial.word, color);
	return frame(
		header(TILES[kind], on ? color : COLOR.label, high ? "Fernlicht" : "", COLOR.early) +
			value(dial.word ?? "–", on ? COLOR.value : COLOR.muted, 108, 36) +
			art(symbol) +
			(dial.level !== undefined && dial.top ? steps(dial.level, dial.top, color) : line(START, END, on ? color : COLOR.track)),
	);
}

function dashStrip(view: View, connection: Connection & { online: true }, settings: StripSettings, delayAt: DelayAt): string {
	const { trip, bus } = connection;
	if (view === "speed") {
		if (!bus || bus.speed === undefined) return message(TILES.speed, bus ? "Keine Daten" : "Kein Bus");
		const fast = tooFast(bus);
		const { speed, limit } = bus;
		const size = limit !== undefined && limit >= 100 ? 22 : 30;
		return frame(
			drawText(TILES.speed, LEFT, 24, { face: "text", size: 20, fill: fast ? COLOR.late : COLOR.label }) +
				value(String(Math.round(speed)), fast ? COLOR.late : COLOR.value, 100, 56) +
				(limit === undefined
					? ""
					: `<circle cx="157" cy="41" r="29" fill="${COLOR.value}" stroke="${COLOR.alarm}" stroke-width="8"/>` +
						drawText(String(limit), 157 - measure(String(limit), "display", size) / 2, 41 + size * 0.35, { face: "display", size, fill: COLOR.background })) +
				progress(speed / (limit ?? 100), fast ? COLOR.late : COLOR.route),
		);
	}
	if (!trip) return message(view === "navi" ? TILES.navi : TILES.stop, "Keine Fahrt");
	if (view === "navi") {
		const navi = connection.navi ?? { state: "loading" as const };
		if (navi.state !== "live") return message(TILES.navi, NAVI_MESSAGES[navi.state]);
		const { map, symbol, text } = naviParts(navi, trip.atStop, 130, 80);
		const size = fitLine(text, "display", 76, 24);
		const box = 46 + measure(text, "display", size) + 6;
		return frame(
			map +
				`<rect width="${box.toFixed(0)}" height="40" rx="6" fill="${COLOR.backgroundTop}"/>` +
				`<g transform="translate(2 0) scale(.8)">${symbol}</g>` +
				drawText(text, 40, 28, { face: "display", size, fill: COLOR.value }),
		);
	}
	const delay = delayAt === "arrival" ? trip.delayAtArrival : trip.delay;
	const left = waiting({ ...trip, delay });
	const block = fitBlock(trip.stop, "text", { width: WIDTH, height: 46, maxSize: 28, minSize: 17, leading: 1.02 });
	const step = block.size * 1.02;
	const first = 53 - ((block.lines.length - 1) * step) / 2 + block.size * 0.35;
	return frame(
		header(
			trip.atStop ? "Am Halt" : TILES.stop,
			trip.atStop ? COLOR.route : COLOR.label,
			left !== undefined ? `in ${formatSpan(left)}` : delay === undefined ? "" : formatDelay(delay, settings.format),
			left !== undefined ? COLOR.route : delay === undefined ? COLOR.label : punctuality(delay, settings)[1],
		) +
			block.lines.map((text, i) => drawText(text, LEFT, first + i * step, { face: "text", size: block.size, fill: COLOR.value })).join("") +
			progress(trip.atStop ? 1 : trip.legProgress, COLOR.route),
	);
}

export function renderStrip(kind: StripKind, connection: Connection, settings: StripSettings = {}, delayAt: DelayAt = "now"): string {
	const title = kind === "dash" ? "The Bus" : TILES[kind];
	if (!connection.online) return message(title, "Nicht verbunden");
	if (kind === "dash") return dashStrip(viewOf(settings), connection, settings, delayAt);
	if (!connection.controls) return message(title, "Kein Bus");
	const dial = connection.controls.dials?.[kind];
	return dial ? dialStrip(kind, dial, connection) : message(title, "Nicht in diesem Bus");
}

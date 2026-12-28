// Gestaltung der Tasten. Jede Taste hat oben eine Beschriftung, in der Mitte den Wert und
// unten eine „Strecke“, die denselben Wert als Position zeigt.
import type { DelayAt } from "./address.ts";
import type { Connection } from "./telemetry.ts";
import { drawText, fitBlock, fitLine, measure } from "./text.ts";
import type { Trip } from "./trip.ts";

export const TILES = {
	delay: "Verspätung",
	stop: "Nächster Halt",
	departure: "Abfahrt",
	clock: "Spielzeit",
	destination: "Ziel",
} as const;
export type TileKind = keyof typeof TILES;

export interface TileSettings {
	/** Bis zu so vielen Sekunden Abweichung gilt der Bus als pünktlich. */
	tolerance?: number | string;
	/** „minutes“ blendet die Sekunden aus. */
	format?: "seconds" | "minutes";
}

export const COLOR = {
	background: "#12151C",
	backgroundTop: "#1C212C",
	track: "#39414F",
	label: "#A9B3C4",
	value: "#FFFFFF",
	muted: "#667081",
	route: "#FFCF33",
	late: "#FF7463",
	early: "#62B6FF",
	onTime: "#4FDD9B",
};

const LEFT = 14;
const RIGHT = 130;
const WIDTH = RIGHT - LEFT;
const LABEL_Y = 32;
const TRACK_Y = 120;
const DEFAULT_TOLERANCE = 60;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
/** Halbe Strichstärke: So schließen die runden Enden der Strecke mit dem Text ab. */
const INSET = 3.5;
const START = LEFT + INSET;
const END = RIGHT - INSET;
const at = (share: number) => START + (END - START) * clamp(share, 0, 1);

export function formatClock(seconds: number): string {
	const minutes = Math.floor(seconds / 60);
	return `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function formatSpan(seconds: number): string {
	const total = Math.abs(Math.round(seconds));
	return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** Plus heißt zu spät, Minus zu früh. */
export function formatDelay(seconds: number, format: TileSettings["format"] = "seconds"): string {
	const minutes = Math.trunc(seconds / 60);
	const zero = format === "minutes" ? minutes === 0 : Math.round(seconds) === 0;
	const sign = zero ? "" : seconds > 0 ? "+" : "−";
	return format === "minutes" ? `${sign}${Math.abs(minutes)}` : sign + formatSpan(seconds);
}

const label = (text: string, fill = COLOR.label, width = WIDTH) =>
	drawText(text, LEFT, LABEL_Y, { face: "text", size: fitLine(text, "text", width, 25), fill });

/** Beschriftung links, Zusatzwert rechts. */
function header(text: string, extra: string, extraFill: string): string {
	const right = drawText(extra, RIGHT, LABEL_Y, { face: "text", size: 25, fill: extraFill, align: "right" });
	return label(text, COLOR.label, WIDTH - measure(extra, "text", 25) - 8) + right;
}

function bigValue(text: string, fill = COLOR.value): string {
	const size = fitLine(text, "display", WIDTH, 58);
	return drawText(text, LEFT, 74 + size * 0.35, { face: "display", size, fill });
}

function name(text: string, fill = COLOR.value): string {
	const leading = 1.02;
	const block = fitBlock(text, "text", { width: WIDTH, height: 68, maxSize: 33, minSize: 17, leading });
	const step = block.size * leading;
	const first = 73 - ((block.lines.length - 1) * step) / 2 + block.size * 0.35;
	return block.lines
		.map((line, i) => drawText(line, LEFT, first + i * step, { face: "text", size: block.size, fill }))
		.join("");
}

const line = (from: number, to: number, stroke: string, dash = "") =>
	`<path d="M${from.toFixed(1)} ${TRACK_Y}H${to.toFixed(1)}" stroke="${stroke}" stroke-width="7" stroke-linecap="round"${dash && ` stroke-dasharray="${dash}"`}/>`;
const dot = (x: number, fill: string) =>
	`<circle cx="${x.toFixed(1)}" cy="${TRACK_Y}" r="9" fill="${fill}" stroke="${COLOR.background}" stroke-width="4"/>`;
const ring = (x: number, stroke: string) =>
	`<circle cx="${x.toFixed(1)}" cy="${TRACK_Y}" r="7" fill="${COLOR.background}" stroke="${stroke}" stroke-width="5"/>`;

function frame(body: string): string {
	return (
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144" width="144" height="144" fill="none">` +
		`<defs><linearGradient id="b" x2="0" y2="1"><stop stop-color="${COLOR.backgroundTop}"/><stop offset="1" stop-color="${COLOR.background}"/></linearGradient></defs>` +
		`<rect width="144" height="144" fill="url(#b)"/>${body}</svg>`
	);
}

function idle(kind: TileKind, message: string): string {
	return frame(label(TILES[kind], COLOR.muted) + name(message, COLOR.muted) + line(START, END, COLOR.track, "0.1 13.61"));
}

function delayTile(trip: Trip, settings: TileSettings): string {
	if (trip.delay === undefined) return idle("delay", "Keine Daten");
	const tolerance = Number(settings.tolerance ?? DEFAULT_TOLERANCE);
	const limit = Number.isFinite(tolerance) && tolerance > 0 ? tolerance : DEFAULT_TOLERANCE;
	const [word, fill] =
		trip.delay >= limit
			? ["Zu spät", COLOR.late]
			: trip.delay <= -limit
				? ["Zu früh", COLOR.early]
				: ["Pünktlich", COLOR.onTime];
	// Mitte = pünktlich, Rand = fünf Minuten oder mehr.
	const x = at(0.5 + trip.delay / 600);
	const middle = at(0.5);
	return frame(
		label(word, fill) +
			bigValue(formatDelay(trip.delay, settings.format)) +
			line(START, END, COLOR.track) +
			line(Math.min(x, middle), Math.max(x, middle), fill) +
			// Liegt der Punkt fast auf der Mitte, würde die Markierung nur halb hervorschauen.
			(Math.abs(x - middle) < 13
				? ""
				: `<path d="M${middle} ${TRACK_Y - 11}V${TRACK_Y + 11}" stroke="${COLOR.label}" stroke-width="3" stroke-linecap="round"/>`) +
			dot(x, fill),
	);
}

function stopTile(trip: Trip): string {
	const x = at(trip.legProgress);
	const track = trip.atStop
		? line(START, END, COLOR.route) + dot(END, COLOR.route)
		: line(START, END, COLOR.track) + line(START, x, COLOR.route) + ring(END, COLOR.label) + dot(Math.min(x, END - 14), COLOR.route);
	return frame((trip.atStop ? label("Am Halt", COLOR.route) : label(TILES.stop)) + name(trip.stop) + track);
}

function departureTile(trip: Trip): string {
	if (trip.departure === undefined) return idle("departure", "Keine Daten");
	const left = trip.untilDeparture;
	const overdue = left !== undefined && left < 0;
	// Bei Überziehung steht hier derselbe Wert wie auf der Taste „Verspätung“.
	const late = overdue ? (trip.delay ?? -left) : 0;
	const extra = left === undefined || Math.max(left, late) >= 6000 ? "" : overdue ? formatDelay(late) : (left < 600 ? "in " : "") + formatSpan(left);
	const fill = overdue ? COLOR.late : COLOR.route;
	// Die Strecke läuft in den letzten fünf Minuten vor der Abfahrt voll.
	const x = at(left === undefined ? 0 : 1 - left / 300);
	return frame(
		(extra ? header(TILES.departure, extra, fill) : label(TILES.departure)) +
			bigValue(formatClock(trip.departure)) +
			line(START, END, COLOR.track) +
			line(START, x, fill),
	);
}

function clockTile(clock: number): string {
	return frame(
		label(TILES.clock) +
			bigValue(formatClock(clock)) +
			line(START, END, COLOR.track) +
			line(START, at((clock % 60) / 60), COLOR.label),
	);
}

function destinationTile(trip: Trip): string {
	const x = at(trip.stopsTotal > 1 ? 1 - trip.stopsLeft / (trip.stopsTotal - 1) : 1);
	const arrived = trip.stopsLeft === 0;
	return frame(
		(arrived ? label("Angekommen", COLOR.route) : header(TILES.destination, `noch ${trip.stopsLeft}`, COLOR.route)) +
			name(trip.destination) +
			line(START, END, COLOR.track) +
			line(START, x, COLOR.route) +
			(arrived ? dot(END, COLOR.route) : ring(END, COLOR.label)),
	);
}

export function renderTile(kind: TileKind, connection: Connection, settings: TileSettings = {}, delayAt: DelayAt = "now"): string {
	if (!connection.online) return idle(kind, "Spiel nicht verbunden");
	if (kind === "clock") return connection.clock === undefined ? idle(kind, "Keine Daten") : clockTile(connection.clock);
	if (!connection.trip) return idle(kind, "Keine Fahrt");
	const { delay, delayAtArrival } = connection.trip;
	const trip = { ...connection.trip, delay: delayAt === "arrival" ? delayAtArrival : delay };
	switch (kind) {
		case "delay":
			return delayTile(trip, settings);
		case "stop":
			return stopTile(trip);
		case "departure":
			return departureTile(trip);
		case "destination":
			return destinationTile(trip);
	}
}

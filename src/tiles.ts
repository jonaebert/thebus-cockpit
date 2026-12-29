// Gestaltung der Tasten. Jede Taste hat oben eine Beschriftung, in der Mitte den Wert und
// unten eine „Strecke“, die denselben Wert als Position zeigt.
import type { DelayAt } from "./address.ts";
import type { Bus } from "./bus.ts";
import { CONTROLS, doorNumber, select, variant, VARIANTS, type Choice, type Control, type ControlKind, type Controls, type Wing } from "./controls.ts";
import { switchName } from "./names.ts";
import type { Navi, NaviView, Point } from "./navi.ts";
import type { Connection } from "./telemetry.ts";
import { drawText, fitBlock, fitLine, measure } from "./text.ts";
import type { Trip } from "./trip.ts";

export const TILES = {
	delay: "Verspätung",
	stop: "Nächster Halt",
	departure: "Abfahrt",
	clock: "Spielzeit",
	destination: "Ziel",
	navi: "Navi",
	speed: "Tempo",
	request: "Haltewunsch",
	door: "Tür",
	clearance: "Türfreigabe",
	parkbrake: "Feststellbremse",
	stopbrake: "Haltebremse",
	left: "Blinker links",
	right: "Blinker rechts",
	warning: "Warnblinker",
	kneel: "Kneeling",
	ramp: "Rampe",
	light: "Innenlicht",
	driverlight: "Fahrerlicht",
	headlight: "Fahrlicht",
	highbeam: "Fernlicht",
	fog: "Nebellicht",
	wiper: "Wischer",
	engine: "Motor",
	gear: "Gang",
	aircon: "Klima",
	temperature: "Temperatur",
	custom: "Schalter",
	fuel: "Tank",
	passengers: "Fahrgäste",
} as const;
export type TileKind = keyof typeof TILES;

export interface TileSettings extends Choice {
	/** Bis zu so vielen Sekunden Abweichung gilt der Bus als pünktlich. */
	tolerance?: number | string;
	/** „minutes“ blendet die Sekunden aus. */
	format?: "seconds" | "minutes";
	/** Eigene Beschriftung der freien Taste. */
	label?: string;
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
	alarm: "#D92B22",
	wheelchair: "#1668D9",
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

function idle(kind: TileKind, message: string, title: string = TILES[kind]): string {
	return frame(label(title, COLOR.muted) + name(message, COLOR.muted) + line(START, END, COLOR.track, "0.1 13.61"));
}

/** Kurze Meldung nach dem Druck auf eine Tür, die der Bus gerade nicht öffnen lässt. */
export function blockedDoorTile(door: number): string {
	return frame(label(`${TILES.door} ${door}`, COLOR.late) + name("Erst Freigabe oder Haltebremse") + line(START, END, COLOR.late));
}

/** Wort und Farbe zur Abweichung in Sekunden. */
export function punctuality(delay: number, settings: TileSettings): [string, string] {
	const tolerance = Number(settings.tolerance ?? DEFAULT_TOLERANCE);
	const limit = Number.isFinite(tolerance) && tolerance > 0 ? tolerance : DEFAULT_TOLERANCE;
	return delay >= limit ? ["Zu spät", COLOR.late] : delay <= -limit ? ["Zu früh", COLOR.early] : ["Pünktlich", COLOR.onTime];
}

/**
 * Sekunden bis zur Abfahrt, solange der Bus planmäßig am Halt wartet, etwa in der Pause vor der
 * Fahrt. Dann ist „0:00 pünktlich“ keine Auskunft.
 */
export const waiting = ({ atStop, delay, untilDeparture }: Trip) =>
	atStop && delay === 0 && untilDeparture !== undefined && untilDeparture > 0 ? untilDeparture : undefined;

function waitingTile(left: number, format: TileSettings["format"]): string {
	return frame(
		label("Abfahrt in", COLOR.route) +
			bigValue(format === "minutes" ? `${Math.ceil(left / 60)} min` : formatSpan(left)) +
			line(START, END, COLOR.track) +
			// Wie auf der Taste „Abfahrt“: Die Strecke läuft in den letzten fünf Minuten voll.
			line(START, at(1 - left / 300), COLOR.route),
	);
}

function delayTile(trip: Trip, settings: TileSettings): string {
	if (trip.delay === undefined) return idle("delay", "Keine Daten");
	const left = waiting(trip);
	if (left !== undefined) return waitingTile(left, settings.format);
	const [word, fill] = punctuality(trip.delay, settings);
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
	const passed = left !== undefined && left < 0;
	// An der Endstation kann der Bus zu früh angekommen sein. Dann ist nach der Abfahrtszeit nichts überfällig.
	const overdue = passed && (trip.delay === undefined || trip.delay > 0);
	// Bei Überziehung steht hier derselbe Wert wie auf der Taste „Verspätung“.
	const late = overdue ? (trip.delay ?? -left) : 0;
	const extra = left === undefined || (passed && !overdue) || Math.max(left, late) >= 6000 ? "" : overdue ? formatDelay(late) : (left < 600 ? "in " : "") + formatSpan(left);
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
		(arrived ? label("Angekommen", COLOR.route) : header(TILES.destination, trip.stopsLeft === 1 ? "1 Halt" : `${trip.stopsLeft} Halte`, COLOR.route)) +
			name(trip.destination) +
			line(START, END, COLOR.track) +
			line(START, x, COLOR.route) +
			(arrived ? dot(END, COLOR.route) : ring(END, COLOR.label)),
	);
}

/** Pixel je Meter. Nach vorn reicht der Ausschnitt rund 170 Meter. */
const MAP_SCALE = 0.6;
const BUS_X = 72;
const BUS_Y = 118;

export function formatDistance(metres: number): string {
	const rounded = Math.round(Math.max(0, metres) / 10) * 10;
	return rounded < 1000 ? `${rounded} m` : `${(rounded / 1000).toFixed(1).replace(".", ",")} km`;
}

/** Straßen, Route und Bus mit Fahrtrichtung nach oben, dazu Zeichen und Entfernung für die Kopfzeile. */
export function naviParts(navi: NaviView, atStop: boolean, busX: number, busY: number) {
	const place = ([x, y]: Point): Point => [busX + x * MAP_SCALE, busY - y * MAP_SCALE];
	const draw = (points: Point[]) =>
		"M" + points.map((p) => place(p).map((v) => clamp(v, -999, 999).toFixed(1)).join(" ")).join("L");
	const lines = (d: string, color: string, width: number) =>
		`<path d="${d}" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
	const { route, roads, turn, stop } = navi;
	// Alles hinter dem Kartenrand weglassen, sonst wird das Bild bei langen Linien unnötig groß.
	const end = route.findIndex(([x, y]) => Math.hypot(x, y) > 400);
	const [stopX, stopY] = stop ? place(stop.at) : [0, 0];
	const turnNext = turn && (!stop || turn.metres < stop.metres);
	const metres = turnNext ? turn.metres : stop?.metres;
	const bend = `<path d="M14 22H27a7 7 0 0 1 7 7V37M21 14L13 22L21 30" stroke="${COLOR.route}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
	const symbol = turnNext
		? turn.direction === "left"
			? bend
			: `<g transform="translate(48)"><g transform="scale(-1 1)">${bend}</g></g>`
		: `<circle cx="24" cy="25" r="9" stroke="${COLOR.route}" stroke-width="5"/>`;
	const text = atStop && !turnNext ? "Am Halt" : metres === undefined ? "Navi" : formatDistance(metres);
	const map =
		(roads.length ? lines(roads.map(draw).join(""), COLOR.track, 6) : "") +
		lines(draw(end < 0 ? route : route.slice(0, end + 1)), COLOR.route, 7) +
		(stop ? `<circle cx="${stopX.toFixed(1)}" cy="${stopY.toFixed(1)}" r="7" fill="${COLOR.background}" stroke="${COLOR.value}" stroke-width="5"/>` : "") +
		`<path d="M${busX} ${busY - 16}L${busX + 12} ${busY + 12}L${busX} ${busY + 5}L${busX - 12} ${busY + 12}Z" fill="${COLOR.value}" stroke="${COLOR.background}" stroke-width="4" stroke-linejoin="round" paint-order="stroke"/>`;
	return { map, symbol, text };
}

function naviTile(navi: NaviView, atStop: boolean): string {
	const { map, symbol, text } = naviParts(navi, atStop, BUS_X, BUS_Y);
	const width = RIGHT - 46;
	return frame(
		map +
			`<rect width="144" height="46" fill="${COLOR.backgroundTop}"/>` +
			symbol +
			drawText(text, 46, 35, { face: "display", size: fitLine(text, "display", width, 30), fill: COLOR.value }),
	);
}

/** Erst ab so vielen km/h über dem Limit gilt der Bus als zu schnell. */
const SPEED_TOLERANCE = 3;
export const tooFast = ({ speed, limit }: Bus) => speed !== undefined && limit !== undefined && Math.round(speed) >= limit + SPEED_TOLERANCE;

function speedTile({ speed, limit }: Bus): string {
	if (speed === undefined) return idle("speed", "Keine Daten");
	const fast = tooFast({ speed, limit });
	const fill = fast ? COLOR.late : COLOR.route;
	const text = limit === undefined ? "" : String(limit);
	const sign =
		limit === undefined
			? ""
			: `<circle cx="105" cy="36" r="23" fill="${COLOR.value}" stroke="${COLOR.alarm}" stroke-width="7"/>` +
				drawText(text, 105 - measure(text, "display", limit < 100 ? 28 : 21) / 2, limit < 100 ? 46 : 43.5, {
					face: "display", size: limit < 100 ? 28 : 21, fill: COLOR.background,
				});
	// Ohne Limit reicht die Strecke bis 100 km/h.
	const x = at(speed / (limit ?? 100));
	return frame(
		label(TILES.speed, fast ? COLOR.late : COLOR.label, limit === undefined ? WIDTH : 62) +
			drawText(String(Math.round(speed)), LEFT, 102, { face: "display", size: 58, fill: fast ? COLOR.late : COLOR.value }) +
			sign +
			line(START, END, COLOR.track) +
			line(START, x, fill),
	);
}

/** Person im Rollstuhl, von der Seite. */
const WHEELCHAIR =
	`<circle cx="67" cy="46" r="6.5" fill="${COLOR.value}"/>` +
	`<path d="M67 59V80H84L91 98H98M69 67H82M59 70A18 18 0 1 0 77 95" stroke="${COLOR.value}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`;

/** Kurze Meldung, wenn der Bus keinen Schalter zum Zurücksetzen hat. */
export function noResetTile(): string {
	return frame(label(TILES.request) + name("Nicht verfügbar") + line(START, END, COLOR.track, "0.1 13.61"));
}

/** Während der Fahrt: erst der zweite Druck gilt. */
export function confirmTile(): string {
	return frame(label("Fahrt läuft", COLOR.late) + name("Nochmal drücken") + line(START, END, COLOR.late));
}

function fuelTile({ fuel }: Bus): string {
	if (!fuel) return idle("fuel", "Keine Daten");
	const fill = fuel.low ? COLOR.late : COLOR.onTime;
	return frame(
		label(fuel.electric ? "Akku" : TILES.fuel, fuel.low ? COLOR.late : COLOR.label) +
			bigValue(`${Math.round(fuel.share * 100)} %`, fuel.low ? COLOR.late : COLOR.value) +
			line(START, END, COLOR.track) +
			line(START, at(fuel.share), fill),
	);
}

function passengersTile({ seats }: Bus): string {
	if (!seats) return idle("passengers", "Keine Daten");
	return frame(
		label(TILES.passengers) +
			bigValue(`${seats.taken}/${seats.total}`, seats.taken ? COLOR.value : COLOR.muted) +
			line(START, END, COLOR.track) +
			(seats.taken ? line(START, at(seats.taken / seats.total), COLOR.route) : ""),
	);
}

/** Gestrichelt heißt wie bei den Bedientasten: Diese Taste kann hier nur anzeigen. */
function requestTile({ stopRequest }: Bus, resettable: boolean): string {
	const dash = resettable ? "" : "0.1 13.61";
	if (stopRequest === undefined) return idle("request", "Dieser Bus meldet nichts");
	if (stopRequest === "none") return frame(label(TILES.request, COLOR.muted) + bigValue("Keiner", COLOR.muted) + line(START, END, COLOR.track, dash));
	// Die ganze Taste leuchtet, damit der Wunsch auch im Augenwinkel auffällt.
	const wheelchair = stopRequest === "wheelchair";
	return frame(
		`<rect width="144" height="144" fill="${wheelchair ? COLOR.wheelchair : COLOR.alarm}"/>` +
			label(wheelchair ? "Rollstuhl" : TILES.request, COLOR.value) +
			(wheelchair ? WHEELCHAIR : bigValue("STOP")) +
			line(START, END, COLOR.value, dash),
	);
}

const stroke = (d: string, color: string, width = 7) =>
	`<path d="${d}" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const circle = (r: number, color: string) => `<circle cx="72" cy="75" r="${r}" stroke="${color}" stroke-width="6"/>`;
/** Bremsentrommel mit Backen links und rechts, wie im Armaturenbrett. */
const brake = (color: string, letter: string) =>
	circle(22, color) +
	stroke("M38 55Q24 75 38 95M106 55Q120 75 106 95", color, 6) +
	drawText(letter, 72 - measure(letter, "display", 30) / 2, 86, { face: "display", size: 30, fill: color });

/** Vorhängeschloss auf einem gesperrten Flügel, mittig um x. */
const padlock = (x: number) =>
	stroke(`M${x - 4} 73V69a4 4 0 0 1 8 0V73`, COLOR.background, 3) +
	`<rect x="${x - 7}" y="72" width="14" height="11" rx="2" fill="${COLOR.background}"/>`;

const badge = (x: number) =>
	`<rect x="${x - 8}" y="64" width="16" height="24" rx="4" fill="${COLOR.late}"/>` + padlock(x);

/** Zwei Türflügel im Rahmen. Offen stehen sie an den Seiten, gesperrte sind rot. */
function doorSymbol(open: boolean, color: string, locked: Wing[] = [], wings?: Wing[]): string {
	const leaf = (x: number, width: number, fill: string) => `<rect x="${x}" y="49" width="${width}" height="50" rx="3" fill="${fill}"/>`;
	const wing = (side: Wing, closedAt: number, openAt: number) => {
		const moved = open && (wings ? wings.includes(side) : !locked.includes(side));
		if (!locked.includes(side)) return moved ? leaf(openAt, 9, color) : leaf(closedAt, 23, color);
		// Steht der gesperrte Flügel noch offen, sitzt das Schloss auf dem Rahmen daneben.
		if (moved) return leaf(openAt, 9, COLOR.late) + badge(openAt + 4.5);
		return leaf(closedAt, 23, COLOR.late) + padlock(closedAt + 11.5);
	};
	return stroke("M40 101V47H104V101", color, 6) + wing("left", 47, 46) + wing("right", 74, 89);
}

const arrow = (color: string) =>
	`<path d="M28 75L68 46V61H112V89H68V104Z" fill="${color}" stroke="${color}" stroke-width="6" stroke-linejoin="round"/>`;

/** Bus von der Seite über der Fahrbahn, mit Pfeil nach unten oder oben. */
function kneelSymbol(mode: string, color: string): string {
	const bus =
		`<rect x="28" y="55" width="62" height="34" rx="7" stroke="${color}" stroke-width="6"/>` +
		stroke("M38 66H80", color, 6) +
		`<circle cx="43" cy="93" r="6" fill="${color}"/><circle cx="76" cy="93" r="6" fill="${color}"/>`;
	if (mode === "auto") return bus + drawText("A", 111 - measure("A", "display", 34) / 2, 88, { face: "display", size: 34, fill: color });
	return bus + stroke(mode === "down" ? "M112 54V92M102 82L112 93L122 82" : "M112 93V55M102 65L112 54L122 65", color);
}

/** Tür mit schräger Rampe, der Pfeil zeigt die Richtung. */
const rampSymbol = (mode: string, color: string) =>
	stroke("M30 99V47H60V80", color, 6) +
	stroke("M60 81L116 99H30", color) +
	stroke(mode === "out" ? "M76 60H108M98 50L109 60L98 70" : "M110 60H78M88 50L77 60L88 70", color);

/** Deckenleuchte. Die Zahl der Strahlen unterscheidet gedimmt und hell. */
function lightSymbol(mode: string, color: string): string {
	const rays = mode === "dim" ? "M72 85V93" : mode === "bright" ? "M72 85V101M54 84L45 97M90 84L99 97M40 74H28M104 74H116" : "M72 85V97M52 84L43 93M92 84L101 93";
	return stroke("M72 45V54", color) + `<path d="M46 75a26 21 0 0 1 52 0z" fill="${color}" stroke="${color}" stroke-width="6" stroke-linejoin="round"/>` + stroke(rays, color);
}

/** Lenkrad unter einer Lampe. */
const driverSymbol = (color: string) =>
	`<circle cx="72" cy="82" r="21" stroke="${color}" stroke-width="6"/>` +
	stroke("M52 81H92M72 84V102", color, 6) +
	stroke("M72 45V52M50 49L55 55M94 49L89 55", color, 6);

/** Scheinwerfer mit Strahlen nach links. `beam`: Richtung der Strahlen. */
const lamp = (color: string, beam: string) =>
	`<path d="M78 55C100 55 110 64 110 75C110 86 100 95 78 95Z" fill="${color}" stroke="${color}" stroke-width="6" stroke-linejoin="round"/>` + stroke(beam, color, 6);
const LOW_BEAM = "M64 58L36 66M64 75L36 83M64 92L36 100";
const HIGH_BEAM = "M64 58H34M64 75H34M64 92H34";
const fogSymbol = (mode: string, color: string) => {
	const symbol = lamp(color, LOW_BEAM) + stroke("M50 49q7 9 0 17t0 17t0 17", color, 5);
	// Das Schlusslicht leuchtet nach hinten.
	return mode === "rear" ? `<g transform="translate(144) scale(-1 1)">${symbol}</g>` : symbol;
};

/*
 * Zeichen mit kleinem Wort darunter (Fahrlicht und Wischer). Jedes Zeichen sitzt mittig um
 * (72, 66) und bleibt zwischen y 46 und 86, damit Beschriftung und Wort frei stehen.
 */
const captioned = (symbol: string, word: string, color: string) =>
	symbol + drawText(word, 72 - measure(word, "text", 23) / 2, 108, { face: "text", size: 23, fill: color });

/** Große Lampe, flache Seite bei x, 33 breit. */
const headlamp = (x: number, color: string) =>
	`<path d="M${x} 47C${x + 22} 47 ${x + 33} 55 ${x + 33} 66C${x + 33} 77 ${x + 22} 85 ${x} 85Z" fill="${color}" stroke="${color}" stroke-width="5" stroke-linejoin="round"/>`;
/** Abblendlicht: die Lampe nah an der Mitte, links kurze geneigte Strahlen. */
const lowBeam = (color: string) => headlamp(70, color) + stroke("M60 49L42 55M60 63L42 69M60 77L42 83", color, 6);
/** Standlicht: zwei kleine Leuchten, Rücken an Rücken. */
const parkingLight = (color: string) => {
	const side =
		`<path d="M77 55C87 55 92 60 92 66C92 72 87 77 77 77Z" fill="${color}" stroke="${color}" stroke-width="5" stroke-linejoin="round"/>` +
		stroke("M100 56L108 52M101 66H110M100 76L108 80", color, 5);
	return side + `<g transform="translate(144) scale(-1 1)">${side}</g>`;
};

/** Zeichen je Stellung des Lichtschalters. Ohne Licht steht die Lampe allein in der Mitte. */
export function headlightArt(word: string | undefined, color: string): string {
	return (
		word === "Stand"
			? parkingLight(color)
			: word === "Nebel"
				? lowBeam(color) + stroke("M51 47q6 9.5 0 19t0 19", color, 5)
				: word === "Abblend"
					? lowBeam(color)
					: headlamp(56, color)
	);
}
const headlightSymbol = (word: string | undefined, color: string) => captioned(headlightArt(word, color), word ?? "", color);

/** Bewegungsbögen links vom Arm, um den Drehpunkt (72, 84): einer bei „Normal“, zwei bei „Schnell“. */
const WIPER_MOTION: Record<string, string> = {
	Normal: "M55.7 67.7A23 23 0 0 1 72 61",
	Schnell: "M60.7 72.7A16 16 0 0 1 72 68M51.5 63.5A29 29 0 0 1 72 55",
};

/**
 * Frontscheibe als Fächer mit einem Wischerarm. Aus liegt er unten, bei „Intervall“ steht er im
 * gestrichelten Feld, bei „Normal“ und „Schnell“ schwingt er und zieht Bögen hinter sich her.
 */
export function wiperArt(word: string | undefined, color: string): string {
	const motion = WIPER_MOTION[word ?? ""];
	const arm = `M72 84L${word === "Aus" ? "53 62" : motion ? "90 57" : "72 53"}`;
	const dash = word === "Intervall" ? ` stroke-dasharray="7 11"` : "";
	const field = `<path d="M36 60Q72 34 108 60L86 82Q72 72 58 82Z" stroke="${color}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"${dash}/>`;
	const pivot = `<circle cx="72" cy="84" r="5" fill="${color}"/>`;
	return field + (motion ? stroke(motion, color, 5) : "") + stroke(arm, COLOR.background, 13) + stroke(arm, color, 6) + pivot;
}
const wiperSymbol = (word: string | undefined, color: string) => captioned(wiperArt(word, color), word ?? "", color);

/** Motorblock, wie die Motorkontrollleuchte. */
const engineSymbol = (color: string) =>
	stroke("M58 50H86M72 50V60M46 62H92L102 72H110V66M110 66V96M110 90H102L94 98H62L52 88H46V62M32 66V84M32 75H46", color, 6);

/** Schneeflocke. */
const airconSymbol = (color: string) =>
	stroke("M72 46V104M47 60L97 90M47 90L97 60M64 50L72 57L80 50M64 100L72 93L80 100", color, 6);

/** Thermometer mit Pfeil für wärmer oder kälter, als reine Anzeige ohne. */
const temperatureSymbol = (mode: string, color: string) =>
	stroke("M56 82V52a7 7 0 0 1 14 0V82a14 14 0 1 1-14 0Z", color, 6) +
	(mode === "show" ? "" : stroke(mode === "colder" ? "M94 54V96M84 86L94 97L104 86" : "M94 96V54M84 64L94 53L104 64", color));

/** Kippschalter. */
const switchSymbol = (on: boolean, color: string) =>
	`<rect x="40" y="58" width="64" height="34" rx="17" stroke="${color}" stroke-width="6"/>` + `<circle cx="${on ? 87 : 57}" cy="75" r="10" fill="${color}"/>`;

/** Der Buchstabe des Gangs, groß. */
const gearSymbol = (letter: string, color: string) =>
	drawText(letter, 72 - measure(letter, "display", 72) / 2, 100, { face: "display", size: 72, fill: color });

const GEAR_COLORS: Record<string, string> = { D: COLOR.route, N: COLOR.value, R: COLOR.late };

interface Look {
	/** Farbe, solange die Funktion an ist. */
	color: string;
	symbol(on: boolean, color: string, locked?: Wing[], wings?: Wing[], mode?: string): string;
}

const LOOKS: Record<ControlKind, Look> = {
	door: { color: COLOR.route, symbol: doorSymbol },
	clearance: {
		color: COLOR.onTime,
		symbol: (on, color) => doorSymbol(false, color) + (on ? stroke("M58 74L68 84L88 62", COLOR.background) : ""),
	},
	parkbrake: { color: COLOR.late, symbol: (_, color) => brake(color, "P") },
	stopbrake: { color: COLOR.route, symbol: (_, color) => brake(color, "H") },
	left: { color: COLOR.onTime, symbol: (_, color) => arrow(color) },
	right: { color: COLOR.onTime, symbol: (_, color) => `<g transform="translate(144) scale(-1 1)">${arrow(color)}</g>` },
	warning: {
		color: COLOR.late,
		symbol: (_, color) => stroke("M72 47L107 101H37Z", color, 9) + stroke("M72 68V82M72 91V91.1", color),
	},
	kneel: { color: COLOR.route, symbol: (_, color, __, ___, mode = "down") => kneelSymbol(mode, color) },
	ramp: { color: COLOR.early, symbol: (_, color, __, ___, mode = "out") => rampSymbol(mode, color) },
	light: { color: COLOR.route, symbol: (_, color, __, ___, mode = "toggle") => lightSymbol(mode, color) },
	driverlight: { color: COLOR.route, symbol: (_, color) => driverSymbol(color) },
	headlight: { color: COLOR.onTime, symbol: (_, color, __, ___, word) => headlightSymbol(word, color) },
	highbeam: { color: COLOR.early, symbol: (_, color) => lamp(color, HIGH_BEAM) },
	fog: { color: COLOR.route, symbol: (_, color, __, ___, mode = "front") => fogSymbol(mode, color) },
	wiper: { color: COLOR.early, symbol: (_, color, __, ___, word) => wiperSymbol(word, color) },
	engine: { color: COLOR.onTime, symbol: (_, color) => engineSymbol(color) },
	gear: { color: COLOR.route, symbol: (_, color, __, ___, mode = "–") => gearSymbol(mode, color) },
	aircon: { color: COLOR.early, symbol: (_, color) => airconSymbol(color) },
	temperature: { color: COLOR.route, symbol: (_, color, __, ___, mode = "warmer") => temperatureSymbol(mode, color) },
	custom: { color: COLOR.route, symbol: switchSymbol },
};

/** Eine offene Tür geht vor, ohne Haken. Ob die Freigabe an ist, zeigt der Strich unten. */
function clearanceWithOpenDoor(open: number[], control: Control): string {
	const on = control.on === true;
	const title = open.length === 1 ? `${TILES.door} ${open[0]} offen` : `${open.length} Türen offen`;
	return frame(
		label(title, COLOR.route) +
			doorSymbol(true, COLOR.route) +
			line(START, END, on ? COLOR.onTime : COLOR.track, control.events.length ? "" : "0.1 13.61"),
	);
}

/** Ein gestrichelter Strich unten heißt: Diese Taste kann hier nur anzeigen. */
const VARIANT_TITLES: Record<string, string> = {
	"kneel down": "Absenken",
	"kneel up": "Anheben",
	"kneel auto": "Autom. Kneeling",
	"ramp out": "Rampe aus",
	"ramp in": "Rampe ein",
	"light dim": "Gedimmt",
	"light bright": "Hell",
	"headlight up": "Licht weiter",
	"headlight down": "Licht zurück",
	"highbeam flash": "Lichthupe",
	"fog rear": "Nebelschluss",
	"wiper up": "Wischer +",
	"wiper down": "Wischer −",
	"gear d": "Gang D",
	"gear n": "Gang N",
	"gear r": "Gang R",
	"temperature warmer": "Wärmer",
	"temperature colder": "Kälter",
};

const modeOf = (kind: ControlKind, settings: TileSettings) =>
	Object.hasOwn(VARIANTS, kind) ? variant(kind as keyof typeof VARIANTS, settings) : undefined;

/** Diese Tasten zeigen ihre Stufe groß in der Mitte statt eines Zeichens. */
const BIG_WORD: readonly ControlKind[] = ["temperature", "custom"];

function controlTitle(kind: ControlKind, settings: TileSettings, control?: Control): string {
	if (kind === "door") return `${TILES.door} ${doorNumber(settings)}`;
	if (kind === "custom") return settings.label?.trim() || (settings.button ? switchName(settings.button) : TILES.custom);
	return control?.title ?? VARIANT_TITLES[`${kind} ${modeOf(kind, settings)}`] ?? TILES[kind];
}

function controlTile(kind: ControlKind, controls: Controls, settings: TileSettings, ownTiles: number[], readOnly: boolean): string {
	const control = select(controls, kind, settings);
	const title = readOnly ? TILES[kind] : controlTitle(kind, settings, control);
	if (!control) return idle(kind, kind === "custom" && !settings.button ? "Schalter wählen" : "Nicht in diesem Bus", title);
	const { symbol } = LOOKS[kind];
	let { color } = LOOKS[kind];
	let on = control.on === true;
	// Wie im Armaturenbrett: Nebellicht vorn grün wie das Fahrlicht, die Schlussleuchte gelb.
	if (kind === "fog" && variant("fog", settings) === "front") color = COLOR.onTime;
	if (kind === "gear") {
		// Jeder Gang hat seine Farbe. Die Wechseltaste leuchtet in jedem, die festen nur in ihrem.
		const cycles = variant("gear", settings) === "dn";
		const letter = cycles ? control.word : variant("gear", settings).toUpperCase();
		color = GEAR_COLORS[letter ?? ""] ?? color;
		if (cycles) on = control.word !== undefined;
	}
	if (kind === "clearance") {
		// Türen mit eigener Taste zeigen das selbst.
		const open = controls.doors.flatMap((entry, i) => (entry?.on && !ownTiles.includes(i + 1) ? [i + 1] : []));
		if (open.length) return clearanceWithOpenDoor(open, control);
	}
	// Ohne gemeldeten Zustand bleibt das Symbol weiß, damit es nicht wie „aus“ wirkt.
	const lit = on && !control.dim;
	const fill = lit ? color : control.on === undefined ? COLOR.value : COLOR.muted;
	const words = kind === "door" ? ["offen", "zu"] : kind === "kneel" && modeOf(kind, settings) !== "auto" ? ["unten", "oben"] : undefined;
	const big = BIG_WORD.includes(kind) ? control.word : undefined;
	const word = words && control.on !== undefined ? words[on ? 0 : 1]! : kind === "engine" ? (control.word ?? "") : "";
	// Bei „Gang D/N“ steht der eingelegte Gang groß, bei den übrigen Gangtasten der Gang der Taste.
	const variantName = modeOf(kind, settings);
	const mode =
		kind === "headlight" || kind === "wiper" ? control.word : kind !== "gear" ? (readOnly ? "show" : (control.direction ?? variantName)) : variantName === "dn" ? (control.word ?? "–") : variantName!.toUpperCase();
	// Die Wechseltaste sagt, welcher Gang als Nächstes kommt, damit R niemanden überrascht.
	const next = kind === "gear" && control.next ? `dann ${control.next}` : "";
	return frame(
		(word ? header(title, word, fill) : next ? header(title, next, COLOR.label) : label(title, on ? color : COLOR.label)) +
			(big !== undefined ? bigValue(big, on ? color : control.on === undefined ? COLOR.value : COLOR.muted) : symbol(lit, fill, control.locked, control.wings, mode)) +
			line(START, END, on ? color : COLOR.track, control.events.length && !readOnly ? "" : "0.1 13.61"),
	);
}

export const NAVI_MESSAGES: Record<Exclude<Navi["state"], "live">, string> = {
	loading: "Karte lädt",
	none: "Keine Route",
	off: "Abseits der Route",
};

export function renderTile(
	kind: TileKind,
	connection: Connection,
	settings: TileSettings = {},
	delayAt: DelayAt = "now",
	/** Türen, für die gerade eine eigene Taste zu sehen ist. */
	ownTiles: number[] = [],
	/** Die Funktion liegt auf einem Drehregler, die Taste zeigt sie nur an. */
	readOnly = false,
): string {
	if (!connection.online) return idle(kind, "Spiel nicht verbunden");
	if (kind === "clock") return connection.clock === undefined ? idle(kind, "Keine Daten") : clockTile(connection.clock);
	if ((CONTROLS as readonly string[]).includes(kind)) {
		const title = controlTitle(kind as ControlKind, settings);
		if (!connection.controls) return idle(kind, "Kein Bus", title);
		return controlTile(kind as ControlKind, connection.controls, settings, ownTiles, readOnly);
	}
	if (kind === "fuel" || kind === "passengers") {
		if (!connection.bus) return idle(kind, "Kein Bus");
		return kind === "fuel" ? fuelTile(connection.bus) : passengersTile(connection.bus);
	}
	if (kind === "speed" || kind === "request") {
		if (!connection.bus) return idle(kind, "Kein Bus");
		return kind === "speed" ? speedTile(connection.bus) : requestTile(connection.bus, !connection.controls || !!connection.controls.reset);
	}
	if (!connection.trip) return idle(kind, "Keine Fahrt");
	const { delay, delayAtArrival } = connection.trip;
	const trip = { ...connection.trip, delay: delayAt === "arrival" ? delayAtArrival : delay };
	switch (kind as "delay" | "stop" | "departure" | "destination" | "navi") {
		case "delay":
			return delayTile(trip, settings);
		case "stop":
			return stopTile(trip);
		case "departure":
			return departureTile(trip);
		case "destination":
			return destinationTile(trip);
		case "navi": {
			const navi = connection.navi ?? { state: "loading" };
			return navi.state === "live" ? naviTile(navi, trip.atStop) : idle(kind, NAVI_MESSAGES[navi.state]);
		}
	}
}

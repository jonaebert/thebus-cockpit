// Navi: setzt aus der Route des Spiels und dem Straßennetz eine kleine Karte in Fahrtrichtung zusammen.
// Das Spiel meldet nur die Nummern der Fahrspuren. Abbiegungen ergeben sich hier aus deren Verlauf.
import type { GeoPoint } from "./trip.ts";

/** Meter. In der fertigen Ansicht steht der Bus im Ursprung, y zeigt nach vorn und x nach rechts. */
export type Point = [x: number, y: number];

export interface RawRoute {
	Paths?: { PathLanes?: unknown[] }[];
}

export interface RawRoadmap {
	features?: { id?: unknown; properties?: Record<string, unknown> | null; geometry?: { type?: string; coordinates?: unknown } }[];
}

export interface NaviView {
	state: "live";
	route: Point[];
	roads: Point[][];
	turn?: { direction: "left" | "right"; metres: number };
	/** Nächster Halt, sofern er an der Route liegt, mit der Strecke dorthin. */
	stop?: { at: Point; metres: number };
}

/** Karte lädt noch, keine Route aktiv oder Bus nicht auf der Route. */
export type Navi = NaviView | { state: "loading" | "none" | "off" };

/** So weit reicht die Karte in jede Richtung (Meter). */
const VIEW = 220;
const OFF_ROUTE = 50;
/** So weit voraus werden Abbiegungen angesagt (Meter). */
const LOOK_AHEAD = 500;
const STEP = 5;
/** Eine Abbiegung ist eine Richtungsänderung von mindestens 40° innerhalb von 30 Metern. */
const TURN_SPAN = 30 / STEP;
const TURN_ANGLE = 40;

const METRES_PER_DEGREE = 111_195;
const minus = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
const gap = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export interface Nearest {
	point: Point;
	distance: number;
	/** Strecke vom Anfang der Linie bis zu diesem Punkt. */
	along: number;
	/** Der Punkt liegt zwischen `segment` und `segment + 1`. */
	segment: number;
}

function nearest(line: Point[], to: Point, from = 0): Nearest | undefined {
	let best: Nearest | undefined;
	let along = 0;
	for (let i = 0; i + 1 < line.length; i++) {
		const [a, b] = [line[i]!, line[i + 1]!];
		const length = gap(a, b);
		const [dx, dy] = minus(b, a);
		const [px, py] = minus(to, a);
		const share = length ? Math.min(1, Math.max(0, (px * dx + py * dy) / length ** 2)) : 0;
		const point: Point = [a[0] + dx * share, a[1] + dy * share];
		const distance = gap(point, to);
		const here = along + length * share;
		if (here >= from && (!best || distance < best.distance)) best = { point, distance, along: here, segment: i };
		along += length;
	}
	return best;
}

/** Straßennetz einer Stadt, umgerechnet in Meter. */
export class Roadmap {
	#origin: GeoPoint;
	#lanes = new Map<number, Point[]>();
	/** Umrisse der Fahrspuren, einmal beim Laden berechnet: `near` läuft jede Sekunde. */
	#bounds: [lane: Point[], minX: number, maxX: number, minY: number, maxY: number][];

	constructor(raw: RawRoadmap | undefined) {
		const lines = Object.values(raw?.features ?? []).map((feature, index) => {
			const { type, coordinates } = feature?.geometry ?? {};
			const flat = (type === "MultiLineString" && Array.isArray(coordinates) ? coordinates.flat() : coordinates) as unknown;
			const points = (Array.isArray(flat) ? flat : []).filter(
				(p): p is [number, number] => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]),
			);
			const id = Number(feature?.id ?? feature?.properties?.ID ?? feature?.properties?.id ?? index);
			return { id: Number.isInteger(id) ? id : index, points };
		});
		const first = lines.find((line) => line.points.length > 1)?.points[0];
		// GeoJSON nennt erst die Länge, dann die Breite.
		this.#origin = first ? [first[1], first[0]] : [0, 0];
		for (const { id, points } of lines) {
			if (points.length > 1) this.#lanes.set(id, points.map(([lon, lat]) => this.toMetres([lat, lon])));
		}
		this.#bounds = [...this.#lanes.values()].map((lane) => {
			let [minX, maxX, minY, maxY] = [Infinity, -Infinity, Infinity, -Infinity];
			for (const [x, y] of lane) [minX, maxX, minY, maxY] = [Math.min(minX, x), Math.max(maxX, x), Math.min(minY, y), Math.max(maxY, y)];
			return [lane, minX, maxX, minY, maxY];
		});
	}

	get size(): number {
		return this.#lanes.size;
	}

	toMetres([lat, lon]: GeoPoint): Point {
		const [lat0, lon0] = this.#origin;
		return [(lon - lon0) * METRES_PER_DEGREE * Math.cos((lat0 * Math.PI) / 180), (lat - lat0) * METRES_PER_DEGREE];
	}

	/** Fahrspuren, die in das Quadrat um `center` hineinreichen. */
	near(center: Point): Point[][] {
		const [cx, cy] = center;
		return this.#bounds
			.filter(([, minX, maxX, minY, maxY]) => minX - cx < VIEW && maxX - cx > -VIEW && minY - cy < VIEW && maxY - cy > -VIEW)
			.map(([lane]) => lane);
	}

	/** Verbindet die Fahrspuren der Route zu einer Linie. */
	line(route: RawRoute | undefined): Point[] {
		const line: Point[] = [];
		for (const id of Object.values(route?.Paths ?? []).flatMap((path) => path?.PathLanes ?? [])) {
			const lane = this.#lanes.get(Number(id));
			if (!lane) continue;
			const end = line.at(-1);
			if (!end) {
				line.push(...lane);
				continue;
			}
			// Beim Spurwechsel verläuft die nächste Spur neben der bisherigen. Dann geht es erst ab der
			// Stelle weiter, die der Bus schon erreicht hat, sonst spränge die Linie zurück.
			const join = nearest(lane, end)!;
			if (join.distance > 60) break;
			line.push(...lane.slice(join.segment + 1).filter((p) => gap(p, line.at(-1)!) > 0.5));
		}
		return line;
	}
}

/** Punkt auf der Linie, `along` Meter nach ihrem Anfang. */
function pointAt(line: Point[], along: number): Point {
	let left = along;
	for (let i = 0; i + 1 < line.length; i++) {
		const [a, b] = [line[i]!, line[i + 1]!];
		const length = gap(a, b);
		if (left <= length && length > 0) return [a[0] + ((b[0] - a[0]) * left) / length, a[1] + ((b[1] - a[1]) * left) / length];
		left -= length;
	}
	return line.at(-1)!;
}

/** Erste Abbiegung auf einer Linie, die beim Bus beginnt. */
export function findTurn(line: Point[]): NaviView["turn"] {
	const length = line.reduce((sum, p, i) => sum + (i ? gap(line[i - 1]!, p) : 0), 0);
	const count = Math.floor(Math.min(length, LOOK_AHEAD) / STEP);
	const samples = Array.from({ length: count + 1 }, (_, i) => pointAt(line, i * STEP));
	const headings = samples.slice(1).map((p, i) => Math.atan2(...minus(p, samples[i]!)) * (180 / Math.PI));
	const change = (i: number) => {
		// Schritt für Schritt addiert, damit auch enge Kehren die richtige Seite behalten.
		let sum = 0;
		for (let k = i; k < i + TURN_SPAN && k + 1 < headings.length; k++) sum += ((headings[k + 1]! - headings[k]! + 540) % 360) - 180;
		return sum;
	};
	for (let i = 0; i < headings.length; i++) {
		if (Math.abs(change(i)) < TURN_ANGLE) continue;
		// Die Abbiegung liegt dort, wo die Hälfte der Richtungsänderung geschafft ist.
		let sharpest = i;
		while (Math.abs(change(sharpest + 1)) > Math.abs(change(sharpest))) sharpest++;
		const total = change(sharpest);
		let done = 0;
		let k = sharpest;
		while (k + 1 < headings.length && Math.abs(done) < Math.abs(total) / 2) {
			done += ((headings[k + 1]! - headings[k]! + 540) % 360) - 180;
			k++;
		}
		return { direction: total > 0 ? "right" : "left", metres: k * STEP };
	}
	return undefined;
}

/** Berechnet die Ansicht. `line` ist die Route aus `Roadmap.line`. */
export function navigate(map: Roadmap, line: Point[], bus: GeoPoint, stop: GeoPoint | undefined): Navi {
	if (line.length < 2) return { state: "none" };
	const here = nearest(line, map.toMetres(bus))!;
	if (here.distance > OFF_ROUTE) return { state: "off" };

	const ahead: Point[] = [here.point, ...line.slice(here.segment + 1)];
	const forward = minus(pointAt(ahead, 20), here.point);
	const length = Math.hypot(...forward);
	const [ux, uy] = length > 1 ? [forward[0] / length, forward[1] / length] : [0, 1];
	const turnUp = (p: Point): Point => {
		const [x, y] = minus(p, here.point);
		return [x * uy - y * ux, x * ux + y * uy];
	};

	const target = stop && nearest(line, map.toMetres(stop), here.along);
	return {
		state: "live",
		route: ahead.map(turnUp),
		roads: map.near(here.point).map((lane) => lane.map(turnUp)),
		turn: findTurn(ahead),
		stop: target && target.distance < OFF_ROUTE ? { at: turnUp(target.point), metres: target.along - here.along } : undefined,
	};
}

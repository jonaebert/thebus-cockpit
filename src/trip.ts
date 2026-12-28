// Fahrtlogik: macht aus den Rohdaten des Spiels die Werte, die auf den Tasten stehen.
// Das Spiel liefert keine fertige Verspätung, nur Fahrplanzeiten, Spieluhr und Position.

export type GeoPoint = [lat: number, lon: number];

export interface RawStop {
	StopName?: string;
	ArrivalTime?: string;
	DepartureTime?: string;
	GeoLocation?: number[];
}

export interface RawMission {
	Stops?: RawStop[];
	NextStopIndex?: number | string;
	LastStopReachedIndex?: number | string;
}

export interface RawWorld {
	DateTime?: string;
	IsInMainMenu?: boolean | string;
}

export interface RawPlayer {
	GeoLocation?: number[];
}

export interface Snapshot {
	world?: RawWorld;
	player?: RawPlayer;
	mission?: RawMission;
}

export interface Trip {
	/** Sekunden gegenüber dem Fahrplan: positiv = zu spät, negativ = zu früh. */
	delay?: number;
	/** Haltestelle, an der der Bus steht, sonst die nächste. */
	stop: string;
	atStop: boolean;
	/** Planmäßige Abfahrt an `stop` in Sekunden seit Mitternacht. */
	departure?: number;
	/** Sekunden bis zur Abfahrt, negativ = überfällig. */
	untilDeparture?: number;
	/** Zurückgelegter Anteil zwischen letzter und nächster Haltestelle, 0 bis 1. */
	legProgress: number;
	destination: string;
	/** Noch anzufahrende Haltestellen, die Endstation zählt mit. */
	stopsLeft: number;
	stopsTotal: number;
}

export interface GameState {
	/** Spieluhr in Sekunden seit Mitternacht. */
	clock?: number;
	trip?: Trip;
}

interface Stop {
	name: string;
	arrival?: number;
	departure?: number;
	position?: GeoPoint;
}

const DAY = 24 * 60 * 60;
/** So nah an der Haltestelle gilt der Bus als angekommen (Meter). */
const ARRIVED_WITHIN = 35;
/** So weit weg gilt eine angefahrene Haltestelle als verlassen (Meter). */
const DEPARTED_BEYOND = 60;

/** Liest die Uhrzeit aus „2026-07-03T18:22:30“ oder „18:22“. */
export function parseTime(text: unknown): number | undefined {
	if (typeof text !== "string") return undefined;
	const clock = text.split(/[T ]/).at(-1) ?? "";
	const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(clock);
	if (!match) return undefined;
	return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] ?? 0);
}

/** Zeitspanne von `from` bis `to`, auch über Mitternacht (kürzester Weg). */
export function timeBetween(from: number, to: number): number {
	const span = (((to - from) % DAY) + DAY) % DAY;
	return span > DAY / 2 ? span - DAY : span;
}

function parsePosition(value: unknown): GeoPoint | undefined {
	if (!Array.isArray(value) || value.length < 2) return undefined;
	const [lat, lon] = value;
	return Number.isFinite(lat) && Number.isFinite(lon) ? [lat, lon] : undefined;
}

/** Luftlinie in Metern. */
export function distance(a: GeoPoint, b: GeoPoint): number {
	const rad = Math.PI / 180;
	const north = (b[0] - a[0]) * rad;
	const east = (b[1] - a[1]) * rad * Math.cos(((a[0] + b[0]) / 2) * rad);
	return 6_371_000 * Math.hypot(north, east);
}

function parseIndex(value: unknown): number | undefined {
	if (value === undefined || value === null || value === "") return undefined;
	const index = Number(value);
	return Number.isInteger(index) && index >= 0 ? index : undefined;
}

function parseStop(raw: RawStop): Stop {
	const arrival = parseTime(raw.ArrivalTime);
	const departure = parseTime(raw.DepartureTime);
	return {
		name: raw.StopName?.trim() || "Unbekannt",
		arrival: arrival ?? departure,
		departure: departure ?? arrival,
		position: parsePosition(raw.GeoLocation),
	};
}

/**
 * Verfolgt eine Fahrt über mehrere Abfragen hinweg. Der Verlauf wird gebraucht, weil das Spiel
 * eine Haltestelle ohne Halt möglicherweise nicht sofort weiterschaltet, und um die Verspätung
 * an der Endstation bei der Ankunft festzuhalten.
 */
export class TripTracker {
	#key = "";
	/** Kleinster Index, der noch vor dem Bus liegen kann. */
	#ahead = 0;
	/** Haltestelle, in deren Nähe der Bus zuletzt war. */
	#touched = -1;
	#finalDelay: number | undefined;

	update(snapshot: Snapshot): GameState {
		if (String(snapshot.world?.IsInMainMenu).toLowerCase() === "true") {
			this.#reset("");
			return {};
		}
		const clock = parseTime(snapshot.world?.DateTime);
		const rawStops = snapshot.mission?.Stops;
		if (!Array.isArray(rawStops) || rawStops.length === 0) {
			this.#reset("");
			return { clock };
		}

		const key = rawStops.map((s) => `${s.StopName}@${s.DepartureTime}`).join("|");
		if (key !== this.#key) this.#reset(key);

		const stops = rawStops.map(parseStop);
		const bus = parsePosition(snapshot.player?.GeoLocation);
		return { clock, trip: this.#locate(stops, snapshot.mission!, bus, clock) };
	}

	#reset(key: string): void {
		this.#key = key;
		this.#ahead = 0;
		this.#touched = -1;
		this.#finalDelay = undefined;
	}

	#locate(stops: Stop[], mission: RawMission, bus: GeoPoint | undefined, clock: number | undefined): Trip {
		const last = stops.length - 1;
		const metresTo = (index: number): number => {
			const position = stops[index]?.position;
			return bus && position ? distance(bus, position) : Infinity;
		};

		const reported = parseIndex(mission.NextStopIndex) ?? (parseIndex(mission.LastStopReachedIndex) ?? -1) + 1;
		let next = Math.min(Math.max(reported, this.#ahead), last);
		if (metresTo(next) <= ARRIVED_WITHIN) {
			this.#touched = next;
		} else if (this.#touched === next && next < last && bus && metresTo(next) > DEPARTED_BEYOND) {
			next++;
		}
		this.#ahead = next;

		// Beim Halten meldet das Spiel oft schon die folgende Haltestelle als nächste.
		const candidates = [next - 1, next].filter((i) => metresTo(i) <= ARRIVED_WITHIN);
		const here = candidates.sort((a, b) => metresTo(a) - metresTo(b))[0];
		const shown = here ?? next;
		const stop = stops[shown]!;

		const behind = metresTo(next - 1);
		const before = metresTo(next);
		const legProgress = Number.isFinite(behind + before) && behind + before > 0 ? behind / (behind + before) : 0;

		return {
			delay: clock === undefined ? undefined : this.#delay(stops, here, next, legProgress, clock),
			stop: stop.name,
			atStop: here !== undefined,
			departure: stop.departure,
			untilDeparture:
				clock === undefined || stop.departure === undefined ? undefined : timeBetween(clock, stop.departure),
			legProgress: here === undefined ? legProgress : 1,
			destination: stops[last]!.name,
			stopsLeft: here === undefined ? last - next + 1 : last - here,
			stopsTotal: stops.length,
		};
	}

	#delay(stops: Stop[], here: number | undefined, next: number, progress: number, clock: number): number | undefined {
		if (here !== undefined) {
			const { arrival, departure } = stops[here]!;
			if (arrival === undefined || departure === undefined) return undefined;
			if (here === stops.length - 1 && here > 0) {
				// Nach der Ankunft an der Endstation soll die Verspätung nicht weiterlaufen.
				return (this.#finalDelay ??= timeBetween(arrival, clock));
			}
			const sinceDeparture = timeBetween(departure, clock);
			if (sinceDeparture > 0) return sinceDeparture;
			// Warten auf die erste Abfahrt ist nicht „zu früh“, ebenso die planmäßige Standzeit.
			return here === 0 ? 0 : Math.min(0, timeBetween(arrival, clock));
		}

		const target = stops[next]!.arrival;
		if (target === undefined) return undefined;
		const start = stops[next - 1]?.departure;
		if (start === undefined || progress === 0) {
			// Ohne Position zwischen zwei Halten ist nur sicher, was schon überfällig ist.
			const overdue = timeBetween(target, clock);
			return overdue > 0 ? overdue : undefined;
		}
		const planned = start + timeBetween(start, target) * progress;
		// „+ 0“ macht aus −0 eine gewöhnliche Null.
		return Math.round(timeBetween(planned, clock)) + 0;
	}
}

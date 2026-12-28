// Fragt die Telemetrie-Schnittstelle von The Bus ab, solange mindestens eine Taste sichtbar ist.
import { TripTracker, type GameState, type RawMission, type RawPlayer, type RawWorld } from "./trip.ts";

export type Connection = { online: false } | ({ online: true } & GameState);

const POLL_EVERY = 1000;
const TIMEOUT = 2500;
/** So viele Fehlversuche in Folge werden überbrückt, z. B. während eines Ladebildschirms. */
const TOLERATED_FAILURES = 2;

export class Telemetry {
	#base: string;
	#onChange: (connection: Connection) => void;
	#tracker = new TripTracker();
	#timer: NodeJS.Timeout | undefined;
	#active = false;
	#polling = false;
	#failures = 0;
	current: Connection = { online: false };

	constructor(base: string, onChange: (connection: Connection) => void) {
		this.#base = base;
		this.#onChange = onChange;
	}

	setActive(active: boolean): void {
		this.#active = active;
		if (!active) clearTimeout(this.#timer);
		else if (!this.#polling) {
			clearTimeout(this.#timer);
			void this.#poll();
		}
	}

	async #poll(): Promise<void> {
		this.#polling = true;
		const started = Date.now();
		try {
			// Nacheinander, um den kleinen Webserver im Spiel nicht zu belasten.
			const world = await this.#get<RawWorld>("world");
			const player = await this.#get<RawPlayer>("player");
			const mission = await this.#get<RawMission>("mission");
			this.#failures = 0;
			this.current = { online: true, ...this.#tracker.update({ world, player, mission }) };
		} catch {
			if (++this.#failures > TOLERATED_FAILURES) this.current = { online: false };
		}
		this.#polling = false;
		if (!this.#active) return;
		this.#onChange(this.current);
		this.#timer = setTimeout(() => void this.#poll(), Math.max(100, POLL_EVERY - (Date.now() - started)));
	}

	/** Wirft nur, wenn das Spiel nicht erreichbar ist. Unbrauchbare Antworten ergeben `undefined`. */
	async #get<T extends object>(path: string): Promise<T | undefined> {
		const response = await fetch(`${this.#base}/${path}`, { signal: AbortSignal.timeout(TIMEOUT) });
		const body = await response.text();
		if (!response.ok) return undefined;
		try {
			const data: unknown = JSON.parse(body.replace(/^\uFEFF/, ""));
			return data && typeof data === "object" ? (data as T) : undefined;
		} catch {
			return undefined;
		}
	}
}

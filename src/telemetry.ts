// Fragt die Telemetrie-Schnittstelle von The Bus ab, solange mindestens eine Taste sichtbar ist.
import { TripTracker, type GameState, type RawMission, type RawPlayer, type RawWorld, type Snapshot } from "./trip.ts";

export type Connection = { online: false } | ({ online: true } & GameState);

const POLL_EVERY = 1000;
const TIMEOUT = 2500;
/** So viele Fehlversuche in Folge werden überbrückt, z. B. während eines Ladebildschirms. */
const TOLERATED_FAILURES = 2;

export class Telemetry {
	#address: string;
	/** Zählt Adresswechsel, damit eine noch laufende Abfrage als veraltet erkannt wird. */
	#generation = 0;
	#onChange: (connection: Connection) => void;
	#tracker = new TripTracker();
	#timer: NodeJS.Timeout | undefined;
	#active = false;
	#polling = false;
	#failures = 0;
	current: Connection = { online: false };
	/** Letzte Rohdaten des Spiels, für die Diagnose auf der Einstellungsseite. */
	raw: Snapshot = {};

	constructor(address: string, onChange: (connection: Connection) => void) {
		this.#address = address;
		this.#onChange = onChange;
	}

	/** Wechselt zu einem anderen Spiel. Bis zu dessen erster Antwort gilt es als nicht verbunden. */
	setAddress(address: string): void {
		if (address === this.#address) return;
		this.#address = address;
		this.#generation++;
		this.#tracker = new TripTracker();
		this.#failures = 0;
		this.current = { online: false };
		this.raw = {};
		this.#onChange(this.current);
		// Läuft gerade eine Abfrage, verwirft sie ihr Ergebnis und startet selbst die nächste.
		this.setActive(this.#active);
	}

	get address(): string {
		return this.#address;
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
		const address = this.#address;
		const generation = this.#generation;
		let connection: Connection | undefined;
		try {
			// Nacheinander, um den kleinen Webserver im Spiel nicht zu belasten.
			const world = await this.#get<RawWorld>(address, "world");
			const player = await this.#get<RawPlayer>(address, "player");
			const mission = await this.#get<RawMission>(address, "mission");
			if (generation === this.#generation) {
				this.#failures = 0;
				this.raw = { world, player, mission };
				connection = { online: true, ...this.#tracker.update(this.raw) };
			}
		} catch {
			if (generation === this.#generation && ++this.#failures > TOLERATED_FAILURES) connection = { online: false };
		}
		this.#polling = false;
		if (connection) this.current = connection;
		if (!this.#active) return;
		if (generation !== this.#generation) return void this.#poll();
		this.#onChange(this.current);
		this.#timer = setTimeout(() => void this.#poll(), Math.max(100, POLL_EVERY - (Date.now() - started)));
	}

	/** Wirft nur, wenn das Spiel nicht erreichbar ist. Unbrauchbare Antworten ergeben `undefined`. */
	async #get<T extends object>(address: string, path: string): Promise<T | undefined> {
		const response = await fetch(`http://${address}/${path}`, { signal: AbortSignal.timeout(TIMEOUT) });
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

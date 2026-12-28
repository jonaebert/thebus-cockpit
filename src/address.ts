// Adresse der Telemetrie-Schnittstelle. Gilt für alle Tasten gemeinsam.

export const DEFAULT_ADDRESS = "127.0.0.1:37337";
const DEFAULT_PORT = 37337;

/** Verspätung unterwegs: im Moment oder voraussichtlich bei Ankunft am nächsten Halt. */
export type DelayAt = "now" | "arrival";

/** Für alle Tasten gemeinsam gespeicherte Einstellungen. */
export interface GlobalSettings {
	address?: string;
	delayAt?: DelayAt;
	/** Nichts blinkt. */
	reduceMotion?: boolean;
}

/**
 * Macht aus einer Eingabe wie „192.168.1.20“ oder „http://spiele-pc:37337/“ die einheitliche
 * Form „Rechner:Port“. Leer ergibt die Standardadresse, Unbrauchbares `undefined`.
 */
export function parseAddress(input: unknown): string | undefined {
	if (input === undefined || input === null) return DEFAULT_ADDRESS;
	if (typeof input !== "string") return undefined;
	const text = input.trim();
	if (!text) return DEFAULT_ADDRESS;
	const match = /^(?:http:\/\/)?([a-z0-9_.-]+|\[[0-9a-f:.]+\])(?::(\d{1,5}))?\/?$/i.exec(text);
	if (!match) return undefined;
	const port = Number(match[2] ?? DEFAULT_PORT);
	const address = `${match[1]!.toLowerCase()}:${port}`;
	return port >= 1 && port <= 65535 && URL.canParse(`http://${address}`) ? address : undefined;
}

// Liest aus den Fahrzeugdaten Tempo, Tempolimit und Haltewunsch.

/** Ausschnitt der Antwort auf `/vehicles/Current`. Wahrheitswerte kommen mitunter als Text. */
export interface RawVehicle {
	VehicleModel?: unknown;
	Speed?: unknown;
	AllowedSpeed?: unknown;
	Doors?: unknown;
	AllLamps?: unknown;
}

export interface Bus {
	/** km/h, auch rückwärts positiv. */
	speed?: number;
	/** km/h. Fehlt, solange das Spiel kein Limit meldet. */
	limit?: number;
	/** Fehlt, wenn dieser Bus keinen Haltewunsch meldet. */
	stopRequest?: "none" | "stop" | "wheelchair";
}

/** Für die Diagnose genügt der Teil, den das Plugin auswertet. */
export function pickVehicle(raw: RawVehicle | undefined): RawVehicle | undefined {
	if (!raw || (raw.Speed === undefined && raw.AllLamps === undefined)) return undefined;
	const { VehicleModel, Speed, AllowedSpeed, Doors, AllLamps } = raw;
	return { VehicleModel, Speed, AllowedSpeed, Doors, AllLamps };
}

function number(value: unknown): number | undefined {
	const parsed = typeof value === "string" && value.trim() ? Number(value) : value;
	return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : undefined;
}

const isOn = (value: unknown) => value === true || String(value).toLowerCase() === "true" || (number(value) ?? 0) > 0;
const entries = (value: unknown) => (value && typeof value === "object" ? Object.entries(value) : []);

/**
 * Jeder Bus nennt seine Lampe anders, zum Beispiel „LED StopRequest“, „DB Stop Request“ oder
 * „TachoStopRequest“. Manche melden den Wunsch auch an den Türen. „ResetStopRequestButton“ ist
 * nur die Beleuchtung des Tasters zum Zurücksetzen.
 */
function stopRequest(raw: RawVehicle): Bus["stopRequest"] {
	const lamps = entries(raw.AllLamps)
		.map(([name, value]) => ({ name: name.toLowerCase().replace(/[^a-z]/g, ""), on: isOn(value) }))
		.filter(({ name }) => name.includes("stoprequest") && !name.includes("reset"));
	const doors = entries(raw.Doors)
		.map(([, door]) => (door as { StopRequest?: unknown } | null)?.StopRequest)
		.filter((value) => value !== undefined);
	if (lamps.some(({ name, on }) => on && name.includes("wheelchair"))) return "wheelchair";
	if (lamps.some(({ on }) => on) || doors.some(isOn)) return "stop";
	return lamps.length || doors.length ? "none" : undefined;
}

export function readBus(raw: RawVehicle | undefined): Bus | undefined {
	if (!raw) return undefined;
	const speed = number(raw.Speed);
	const limit = Math.round(number(raw.AllowedSpeed) ?? 0);
	return {
		...(speed !== undefined && { speed: Math.abs(speed) }),
		...(limit > 0 && { limit }),
		stopRequest: stopRequest(raw),
	};
}

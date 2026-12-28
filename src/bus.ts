// Liest aus den Fahrzeugdaten Tempo, Tempolimit und Haltewunsch.

/** Ausschnitt der Antwort auf `/vehicles/Current`. Wahrheitswerte kommen mitunter als Text. */
export interface RawVehicle {
	VehicleModel?: unknown;
	Speed?: unknown;
	AllowedSpeed?: unknown;
	Doors?: unknown;
	AllLamps?: unknown;
	Buttons?: unknown;
}

export interface Bus {
	/** km/h, auch rückwärts positiv. */
	speed?: number;
	/** km/h. Fehlt, solange das Spiel kein Limit meldet. */
	limit?: number;
	/** Fehlt, wenn dieser Bus keinen Haltewunsch meldet. */
	stopRequest?: "none" | "stop" | "wheelchair";
}

interface RawButton {
	Name?: unknown;
	State?: unknown;
}

/** Schalter rund um Rollstuhl, Rampe und Haltewunsch. Die Liste aller Schalter ist sehr lang. */
const isRelevant = (button: RawButton | null) => /wheelchair|ramp|request/i.test(String(button?.Name));

/** Für die Diagnose genügt der Teil, den das Plugin auswertet. */
export function pickVehicle(raw: RawVehicle | undefined): RawVehicle | undefined {
	if (!raw || (raw.Speed === undefined && raw.AllLamps === undefined)) return undefined;
	const { VehicleModel, Speed, AllowedSpeed, Doors, AllLamps, Buttons } = raw;
	return { VehicleModel, Speed, AllowedSpeed, Doors, AllLamps, Buttons: Array.isArray(Buttons) ? Buttons.filter(isRelevant) : undefined };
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
 * nur die Beleuchtung des Tasters zum Zurücksetzen. Für den Rollstuhl hat nur MAN eine eigene Lampe,
 * Solaris und Ebusco haben stattdessen einen Schalter.
 */
function stopRequest(raw: RawVehicle): Bus["stopRequest"] {
	const lamps = entries(raw.AllLamps)
		.map(([name, value]) => ({ name: name.toLowerCase().replace(/[^a-z]/g, ""), on: isOn(value) }))
		.filter(({ name }) => name.includes("stoprequest") && !name.includes("reset"));
	const doors = entries(raw.Doors)
		.map(([, door]) => (door as { StopRequest?: unknown } | null)?.StopRequest)
		.filter((value) => value !== undefined);
	const wheelchairButton = entries(raw.Buttons).some(([, value]) => {
		const { Name, State } = (value ?? {}) as RawButton;
		return /wheelchair ?request/i.test(String(Name)) && /^(secondary|on|true)$/i.test(String(State));
	});
	if (wheelchairButton || lamps.some(({ name, on }) => on && name.includes("wheelchair"))) return "wheelchair";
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

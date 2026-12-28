// Liest aus den Fahrzeugdaten Tempo, Tempolimit und Haltewunsch und wählt aus, was das Plugin braucht.

/** Ausschnitt der Antwort auf `/vehicles/Current`. Wahrheitswerte kommen mitunter als Text. */
export interface RawVehicle {
	VehicleModel?: unknown;
	Speed?: unknown;
	AllowedSpeed?: unknown;
	Doors?: unknown;
	AllLamps?: unknown;
	Buttons?: unknown;
	FixingBrake?: unknown;
	IndicatorState?: unknown;
	WarningLights?: unknown;
	/** Räder mit Lage und Federweg, für die Anzeige beim Absenken. */
	Wheels?: unknown;
	/** Alle Feldnamen der Antwort, nur für die Diagnose. */
	Fields?: string[];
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

/** Feld ohne Rücksicht auf Groß- und Kleinschreibung. */
export function field(object: unknown, name: string): unknown {
	return entries(object).find(([key]) => key.toLowerCase() === name)?.[1];
}

/** Schalter, die das Plugin auswertet. Die Liste aller Schalter ist sehr lang. */
const isRelevant = (button: unknown) =>
	/wheelchair|ramp|request|door|brake|indicator|warning|kneel|light/i.test(`${String(field(button, "name"))} ${String(field(button, "actions"))}`);

/**
 * Für die Diagnose genügt der Teil, den das Plugin auswertet. Die Groß- und Kleinschreibung
 * der Felder wechselt je nach Spielversion, zum Beispiel „Doors“ und „doors“.
 */
export function pickVehicle(raw: RawVehicle | undefined): RawVehicle | undefined {
	const fields = new Map(Object.entries(raw ?? {}).map(([name, value]) => [name.toLowerCase(), value as unknown]));
	if (!fields.has("speed") && !fields.has("alllamps")) return undefined;
	return {
		VehicleModel: fields.get("vehiclemodel"),
		Speed: fields.get("speed"),
		AllowedSpeed: fields.get("allowedspeed"),
		Doors: fields.get("doors"),
		AllLamps: fields.get("alllamps"),
		Buttons: fields.has("buttons") ? Object.values(fields.get("buttons") ?? {}).filter(isRelevant) : undefined,
		FixingBrake: fields.get("fixingbrake"),
		IndicatorState: fields.get("indicatorstate"),
		WarningLights: fields.get("warninglights"),
		Wheels: fields.get("wheels"),
		Fields: Object.keys(raw!),
	};
}

export function number(value: unknown): number | undefined {
	const parsed = typeof value === "string" && value.trim() ? Number(value) : value;
	return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : undefined;
}

export const isOn = (value: unknown) => value === true || String(value).toLowerCase() === "true" || (number(value) ?? 0) > 0;
export const entries = (value: unknown) => (value && typeof value === "object" ? Object.entries(value) : []);

/**
 * Jeder Bus nennt seine Lampe anders, zum Beispiel „LED StopRequest“, „DB Stop Request“ oder
 * „TachoStopRequest“. Manche melden den Wunsch auch an den Türen. „ResetStopRequestButton“ ist
 * nur die Beleuchtung des Tasters zum Zurücksetzen. Für den Rollstuhl hat MAN eine eigene
 * Lampe, Solaris einen Schalter und Ebusco einen beleuchteten Taster an der Tür. Dessen Lampe
 * „LED_RequestButtonSpecial_Door2“ leuchtet mitunter auch ohne Wunsch. Sie zählt deshalb nur
 * zusammen mit dem Haltewunsch an derselben Tür, „LED_RequestButton_Door2“.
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
	const lit = new Set(entries(raw.AllLamps).filter(([, value]) => isOn(value)).map(([name]) => name));
	const specialButton = [...lit].some((name) => name.includes("RequestButtonSpecial") && lit.has(name.replace("Special", "")));
	if (wheelchairButton || specialButton || lamps.some(({ name, on }) => on && name.includes("wheelchair"))) return "wheelchair";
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

import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { pickVehicle, readBus } from "../src/bus.ts";
import { readControls, select, type Choice, type ControlKind } from "../src/controls.ts";
import { applyDirections } from "../src/drive.ts";
import { actionName, switchName } from "../src/names.ts";
import { Telemetry } from "../src/telemetry.ts";

const button = (Name: string, State: string, Actions: string[], States: string[] = []) => ({ Name, State, Actions, States });
const lightSwitch = (State: string) =>
	button("Light Switch", State, ["Lightswitch", "LightSwitchDown", "LightSwitchUp"], ["Off", "Parking Lights", "Headlights", "Rear Fog Light", "Front Fog Light"]);
const wiper = (State: string) => button("Wiper", State, ["WiperDown", "WiperUp"], ["Fast", "On", "Interval", "Off"]);
const read = (raw: object) => readControls(pickVehicle({ Speed: 0, ...raw }))!;
const pick = (raw: object, kind: ControlKind, choice: Choice = {}) => select(read(raw), kind, choice);

test("Fahrlicht: hoch bis zum Abblendlicht, von dort stufenweise zurück", () => {
	const at = (state: string) => pick({ Buttons: [lightSwitch(state)] }, "headlight")!;
	assert.deepEqual([at("Off").events, at("Off").word, at("Off").on], [["LightSwitchUp"], "Aus", false]);
	assert.deepEqual([at("Parking Lights").events, at("Parking Lights").word], [["LightSwitchUp"], "Stand"]);
	assert.deepEqual(at("Headlights").events, ["LightSwitchDown"]);
	assert.deepEqual(at("Front Fog Light").events, ["LightSwitchDown"]);
	// Dazwischen zählt die letzte Richtung.
	assert.deepEqual(at("Parking Lights").back!.events, ["LightSwitchDown"]);
});

test("Nebellicht am Drehschalter: hin und zurück aufs Abblendlicht", () => {
	const at = (state: string, lamps: object, choice: Choice = {}) => pick({ Buttons: [lightSwitch(state)], AllLamps: lamps }, "fog", choice)!;
	assert.deepEqual(at("Headlights", { "Light Front Fog": 0 }).events, ["LightSwitchUp", "LightSwitchUp"]);
	assert.deepEqual(at("Headlights", { "Light Rear Fog": 0 }, { fog: "rear" }).events, ["LightSwitchUp"]);
	assert.deepEqual(at("Front Fog Light", { "Light Front Fog": 1 }).events, ["LightSwitchDown", "LightSwitchDown"]);
});

test("Nebellicht mit eigenen Aktionen wie im Scania", () => {
	const raw = { Buttons: [button("FogLight", "Primary", ["FogLightOn", "FogLightOff", "None"])], AllLamps: { LightFog: 1 } };
	assert.deepEqual(pick(raw, "fog")!.events, ["FogLightOff"]);
});

test("Wischer: Stufe aus der Stellung, nach „Schnell“ Stufe für Stufe zurück", () => {
	const at = (state: string) => pick({ Buttons: [wiper(state)], WiperLevel: "0" }, "wiper")!;
	assert.deepEqual([at("Off").word, at("Off").events], ["Aus", ["WiperUp"]]);
	assert.equal(at("Interval").word, "Intervall");
	assert.deepEqual(at("Fast").events, ["WiperDown"]);
	assert.deepEqual(at("On").back!.events, ["WiperDown"]);
});

test("Motor: während der Fahrt erst nach Bestätigung", () => {
	const at = (Speed: number) => pick({ Speed, EngineStarted: true, Buttons: [button("Fake Ignition", "Start", ["MotorStartStop"])] }, "engine")!;
	assert.equal(at(0).guard, undefined);
	assert.equal(at(30).guard, true);
	assert.equal(at(-5).guard, true);
	assert.equal(at(0).word, "läuft");
});

test("Gang: eingelegter Gang aus dem Getriebe, D, N und R im Wechsel", () => {
	const raw = (current: string, Speed = 0) => ({ Speed, Gearbox: { CurrentSelector: current }, Buttons: [button("Gear Selector", "Neutral", ["SetGearN", "SetGearR", "SetGearD"])] });
	assert.deepEqual(pick(raw("D"), "gear")!.events, ["SetGearN"]);
	assert.deepEqual(pick(raw("N"), "gear")!.events, ["SetGearD"]);
	assert.deepEqual(pick(raw("R"), "gear")!.events, ["SetGearN"]);
	// Von N aus zählt, wo man vorher war: nach D kommt R, nach R kommt D.
	const down = new Set<string>();
	const next = (current: string) => {
		const controls = read(raw(current));
		applyDirections(controls, down);
		return select(controls, "gear")!.next;
	};
	assert.deepEqual([next("N"), next("D"), next("N"), next("R"), next("N")], ["D", "N", "R", "N", "D"]);
	assert.equal(pick(raw("D"), "gear", { gear: "d" })!.on, true);
	assert.equal(pick(raw("D", 20), "gear", { gear: "r" })!.guard, true);
	assert.equal(pick(raw("N"), "gear", { gear: "r" })!.guard, undefined);
	// Während der Fahrt: aus D heraus mit Nachfrage, von N zurück nach D ohne.
	assert.equal(pick(raw("D", 20), "gear")!.guard, true);
	assert.equal(pick(raw("D", 20), "gear", { gear: "n" })!.guard, true);
	assert.equal(pick(raw("N", 20), "gear", { gear: "r" })!.guard, true);
	assert.equal(pick(raw("N", 20), "gear", { gear: "d" })!.guard, undefined);
	// Ohne Getriebedaten zählt der Schalter.
	assert.equal(pick({ Buttons: [button("Gear Selector", "Drive", ["SetGearD"])] }, "gear", { gear: "d" })!.on, true);
});

test("Klima und Temperatur wie im eCitaro", () => {
	const raw = {
		Buttons: [
			button("Air Condition", "Secondary", ["ToggleAirCondition"]),
			button("Air Condition Temperature", "220", ["SetTemp220", "AirconditionMinus", "AirconditionPlus"]),
		],
	};
	assert.equal(pick(raw, "aircon")!.on, true);
	assert.deepEqual(pick(raw, "temperature")!.events, ["AirconditionPlus"]);
	assert.deepEqual(pick(raw, "temperature", { temperature: "colder" })!.events, ["AirconditionMinus"]);
	assert.equal(pick(raw, "temperature")!.word, "22,0°");
});

test("Freie Taste: Schalter nach Name, unbekannte Aktion fällt auf die erste zurück", () => {
	const raw = { Buttons: [button("Window Shade", "Primary", ["WindowShadeDown", "WindowShadeUp"]), button("vent", "Default", [])] };
	assert.deepEqual(read(raw).switches!.map(({ name }) => name), ["Window Shade"]);
	const chosen = (choice: Choice) => pick(raw, "custom", { button: "Window Shade", ...choice })!;
	assert.deepEqual(chosen({}).events, ["WindowShadeDown"]);
	assert.deepEqual(chosen({ action: "WindowShadeUp" }).events, ["WindowShadeUp"]);
	assert.deepEqual(chosen({ action: "Horn" }).events, ["WindowShadeDown"]);
	assert.deepEqual([chosen({}).word, chosen({}).on], ["Stellung 1", false]);
	assert.equal(pick(raw, "custom", { button: "Dachluke" }), undefined);
});

test("Deutsche Namen, Unbekanntes bleibt", () => {
	assert.equal(switchName("Sun Blind Left"), "Sonnenblende links");
	assert.equal(switchName("Flux Capacitor"), "Flux Capacitor");
	assert.deepEqual(["KneelDown", "WindowShadeUp", "SetTemp225", "Horn"].map(actionName), ["Absenken", "Hoch / weiter", "22,5°", "Betätigen"]);
});

test("Tank, Akku und Sitzplätze", () => {
	const bus = (raw: object) => readBus(pickVehicle({ Speed: 0, ...raw }))!;
	assert.deepEqual(bus({ DisplayFuel: "0.5", GearboxType: "Static" }).fuel, { share: 0.5, electric: true, low: false });
	assert.deepEqual(bus({ CurrentFuel: 36, MaxFuel: 360, GearboxType: "TorqueConverter" }).fuel, { share: 0.1, electric: false, low: true });
	assert.deepEqual(bus({ NumSeats: "37", NumOccupiedSeats: "7" }).seats, { taken: 7, total: 37 });
});

test("Gesendet wird: Lichthupe zurück, Drehschalter Raste für Raste, Sperre während der Fahrt, Wechsel", async (t) => {
	let speed = 0;
	const sent: string[] = [];
	const buttons = [
		button("High Beam", "Primary", ["ToggleTravellerLights"]),
		lightSwitch("Headlights"),
		button("Fake Ignition", "Start", ["MotorStartStop"]),
		button("Window Shade", "Primary", ["WindowShadeDown", "WindowShadeUp"]),
	];
	const game = createServer((request, response) => {
		const [, command, event] = /\/(sendevent\w*)\?event=(.*)/.exec(request.url!) ?? [];
		if (command) sent.push(`${command.slice(9)} ${event}`);
		response.end(JSON.stringify(request.url === "/player" ? { CurrentVehicle: "bus" } : { Speed: speed, EngineStarted: true, Buttons: buttons }));
	});
	game.listen(0, "127.0.0.1");
	await once(game, "listening");
	t.after(() => game.close());
	const telemetry = new Telemetry(`127.0.0.1:${(game.address() as AddressInfo).port}`, () => {});
	const run = async (kind: ControlKind, choice: Choice = {}, confirmed?: string) => {
		sent.length = 0;
		const press = await telemetry.act(kind, choice, confirmed);
		await press.release?.();
		token = press.token;
		return [press.outcome, ...sent];
	};

	let token: string | undefined;
	const toggle = ["press ToggleTravellerLights", "release ToggleTravellerLights"];
	assert.deepEqual(await run("highbeam", { highbeam: "flash" }), ["sent", ...toggle, ...toggle]);
	const step = (event: string) => ["sent", `press ${event}`, `release ${event}`];
	assert.deepEqual(await run("headlight"), step("LightSwitchDown"));
	// Von oben kommend geht es in der Mitte weiter nach unten, von unten kommend nach oben.
	buttons[1] = lightSwitch("Parking Lights");
	assert.deepEqual(await run("headlight"), step("LightSwitchDown"));
	buttons[1] = lightSwitch("Off");
	assert.deepEqual(await run("headlight"), step("LightSwitchUp"));
	buttons[1] = lightSwitch("Parking Lights");
	assert.deepEqual(await run("headlight"), step("LightSwitchUp"));

	speed = 30;
	assert.deepEqual(await run("engine"), ["confirm"]);
	assert.deepEqual(await run("engine", {}, token), ["sent", "press MotorStartStop", "release MotorStartStop"]);

	// Eine Rückfrage für eine andere Aktion bestätigt nichts.
	assert.deepEqual(await run("engine", {}, "bus SetGearN"), ["confirm"]);
	speed = 0;

	const shade = { button: "Window Shade", action: "both" };
	assert.equal((await run("custom", shade))[1], "press WindowShadeDown");
	assert.equal((await run("custom", shade))[1], "press WindowShadeUp");
	assert.equal((await run("custom", shade))[1], "press WindowShadeDown");
});

test("Lichthupe ohne eigenen Taster lässt brennendes Fernlicht an", () => {
	const at = (State: string) => pick({ Buttons: [button("High Beam", State, ["ToggleTravellerLights"])] }, "highbeam", { highbeam: "flash" })!;
	assert.deepEqual([at("Secondary").idle, at("Secondary").again], [true, undefined]);
	assert.deepEqual([at("Primary").idle, at("Primary").again], [undefined, true]);
});

test("Freie Taste mit SetGearD: während der Fahrt aus R nur mit Bestätigung", () => {
	const at = (current: string, Speed: number) =>
		pick({ Speed, Gearbox: { CurrentSelector: current }, Buttons: [button("Gear Selector", "Neutral", ["SetGearD", "SetGearN", "SetGearR"])] }, "custom", { button: "Gear Selector", action: "SetGearD" })!;
	assert.equal(at("R", 20).guard, true);
	assert.equal(at("N", 20).guard, undefined);
	assert.equal(at("R", 0).guard, undefined);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { pickVehicle } from "../src/bus.ts";
import { readControls, select, ToggleMemory, WingMemory, type Wing } from "../src/controls.ts";

const button = (Name: string, State: string, ...Actions: string[]) => ({ Name, State, Actions });
const door = (Name: string, Open = "false") => ({ Name, Open });
const read = (raw: object) => readControls(pickVehicle({ Speed: 0, ...raw }))!;

test("Türen: Namen und Reihenfolge je Bus, offen als Text", () => {
	const { doors } = read({
		Doors: [door("Door Front", "true"), door("Door Fourth"), door("Door Third"), door("Door Second")],
		Buttons: [
			button("Door 1", "false", "DoorFrontOpenClose"), button("Door 2", "false", "MiddleDoorOpenClose"),
			button("Door 3", "false", "RearDoorOpenClose"), button("Door 4", "false", "FourthDoorOpenClose"),
		],
	});
	assert.deepEqual(doors, [
		{ on: true, events: ["DoorFrontOpenClose"] },
		{ on: false, events: ["MiddleDoorOpenClose"] },
		{ on: false, events: ["RearDoorOpenClose"] },
		{ on: false, events: ["FourthDoorOpenClose"] },
	]);
});

test("Gesperrte Flügel der vorderen Tür, wie im Solaris", () => {
	const front = (left: string, right: string) =>
		read({
			Doors: [door("Door Front", "true")],
			Buttons: [
				button("Door 1", "On", "DoorFrontOpenClose"),
				button("Door Lock Left", left, "LockLeftDoor"),
				button("Door Lock Right", right, "LockRightDoor"),
			],
		}).doors[0]!.locked;
	assert.deepEqual(front("Secondary", "Primary"), ["left"]);
	assert.deepEqual(front("Primary", "Secondary"), ["right"]);
	assert.deepEqual(front("Secondary", "Secondary"), ["left", "right"]);
	assert.equal(front("Primary", "Primary"), undefined);
});

test("Gesperrte Flügel im MAN mit einem Schalter für beide Seiten", () => {
	const locked = (State: string) =>
		read({ Doors: [door("Door Front")], Buttons: [button("Door Lock", State, "ToggleDoorLockingLeft", "ToggleDoorLockingRight")] }).doors[0]!.locked;
	assert.equal(locked("Primary"), undefined);
	assert.deepEqual(locked("Secondary"), ["left"]);
	assert.deepEqual(locked("Tertiary"), ["right"]);
});

test("MAN: Umschalten bei offener Tür bewegt keinen Flügel", () => {
	const memory = new WingMemory();
	const front = (State: string, Open: string, Progress: string) => {
		const controls = read({
			Doors: [{ Name: "Door Front", Open, Progress }],
			Buttons: [button("Door Lock", State, "ToggleDoorLockingLeft", "ToggleDoorLockingRight")],
		});
		memory.apply(controls, "man");
		return controls.doors[0]!;
	};
	front("Tertiary", "false", "0.0");
	// Rechts gesperrt: Beim Öffnen und danach steht nur der linke Flügel offen.
	for (const [state, progress] of [["Tertiary", "0.24"], ["Tertiary", "0.5"], ["Primary", "0.5"], ["Secondary", "0.5"]] as const) {
		assert.deepEqual(front(state, "true", progress).wings, ["left"], `${state} ${progress}`);
	}
});

test("Sperren bei offener Tür bewegt keinen Flügel", () => {
	const memory = new WingMemory();
	const front = (open: string, left: string, right: string, Progress = "0.5", vehicle = "bus") => {
		const controls = read({
			Doors: [{ Name: "Door Front", Open: open, Progress }],
			Buttons: [button("Door Lock Left", left, "LockLeftDoor"), button("Door Lock Right", right, "LockRightDoor")],
		});
		memory.apply(controls, vehicle);
		return controls.doors[0]!;
	};
	const locked = "Secondary";
	const free = "Primary";
	// Rechts gesperrt geöffnet, dann links gesperrt und rechts freigegeben: Links bleibt offen.
	assert.deepEqual(front("true", free, locked).wings, ["left"]);
	assert.deepEqual(front("true", locked, free), { on: true, events: [], locked: ["left"], wings: ["left"], travel: 0.5 });
	// Nach dem Schließen zählt beim nächsten Öffnen die neue Sperre.
	assert.equal(front("false", locked, free, "0.0").wings, undefined);
	assert.deepEqual(front("true", locked, free).wings, ["right"]);
	assert.deepEqual(front("true", locked, free, "1.0").wings, ["left", "right"]);
	assert.deepEqual(front("true", free, locked, "0.5", "anderer").wings, ["left"]);
});

test("Türen: ohne Schalter nur Anzeige, ohne Tür nichts", () => {
	// Wie im MAN: nur die vordere Tür hat eine Aktion.
	const man = read({
		Doors: [door("Door Front"), door("Door Rear"), door("Door Middle")],
		Buttons: [button("First Door", "false", "DoorFrontOpenCloseButton")],
	});
	assert.deepEqual(man.doors, [{ on: false, events: ["DoorFrontOpenCloseButton"] }, { on: false, events: [] }, { on: false, events: [] }, undefined]);
	// Zweitürer mit Schalter für eine Tür, die es nicht gibt.
	const short = read({ Doors: [door("Door Front"), door("Door Middle")], Buttons: [button("Door 3", "false", "DoorRearOpenClose")] });
	assert.equal(short.doors[2], undefined);
});

test("Bremsen und Warnblinker", () => {
	const controls = read({
		fixingBrake: "true", WarningLights: false,
		AllLamps: { "LED BusStopBrake": 1, "Bus Stop Brake Emergency Release": 0 },
		Buttons: [
			button("ParkingBrake", "Primary", "FixingBrake"), button("BusStopBrake", "false", "StopBrakeOnOff"),
			button("WarningLights", "Primary", "ToggleWarningLights", "None"),
		],
	});
	assert.deepEqual(controls.parkbrake, { on: true, events: ["FixingBrake"] });
	assert.deepEqual(controls.stopbrake, { on: true, events: ["StopBrakeOnOff"] });
	assert.deepEqual(controls.warning, { on: false, events: ["ToggleWarningLights"] });
	assert.equal(controls.clearance, undefined);
});

test("Haltestellenbremse mit getrennten Aktionen für an und aus", () => {
	const man = (State: string) => read({ Buttons: [button("Bus Stop Brake", State, "BusStopBrakeOn", "BusStopBrakeOff")] }).stopbrake;
	assert.deepEqual(man("Primary"), { on: false, events: ["BusStopBrakeOn"] });
	assert.deepEqual(man("Secondary"), { on: true, events: ["BusStopBrakeOff"] });
});

test("Die Beleuchtung eines Tasters zählt nicht als an", () => {
	const brake = (value: number) => read({ AllLamps: { "LED Stop Brake": value } }).stopbrake?.on;
	assert.equal(brake(0.30000001192092896), false);
	assert.equal(brake(1), true);
});

test("Haltestellenbremse nur mit Lampe, wie im Scania", () => {
	assert.deepEqual(read({ AllLamps: { LedStopBrake: 0 } }).stopbrake, { on: false, events: ["StopBrakeOnOff"] });
});

test("Blinker: Hebel in Rasten oder direkte Aktionen", () => {
	const stalk = (IndicatorState: number) => read({ IndicatorState, Buttons: [button("Indicator", "Primary", "IndicatorDown", "IndicatorUp", "None")] });
	assert.deepEqual(stalk(0).left, { on: false, events: ["IndicatorDown"] });
	assert.deepEqual(stalk(0).right, { on: false, events: ["IndicatorUp"] });
	assert.deepEqual(stalk(-1).left, { on: true, events: ["IndicatorUp"] });
	assert.deepEqual(stalk(-1).right, { on: false, events: ["IndicatorUp", "IndicatorUp"] });
	assert.deepEqual(stalk(1).left, { on: false, events: ["IndicatorDown", "IndicatorDown"] });
	const direct = (IndicatorState: number) =>
		read({ IndicatorState, Buttons: [button("Indicator", "Primary", "SetIndicatorOff", "SetIndicatorDown", "SetIndicatorUp")] });
	assert.deepEqual(direct(1).left, { on: false, events: ["SetIndicatorDown"] });
	assert.deepEqual(direct(1).right, { on: true, events: ["SetIndicatorOff"] });
});

test("MAN: Tür 1 ist ohne Freigabe und Haltestellenbremse blockiert", () => {
	const man = (clearance: string, brake: string, open = "false", action = "DoorFrontOpenCloseButton") =>
		read({
			Doors: [door("Door Front", open)],
			Buttons: [
				button("First Door", "false", action),
				button("DoorClearance", clearance, "ToggleDoorClearance"),
				button("Bus Stop Brake", brake, "BusStopBrakeOn", "BusStopBrakeOff"),
			],
		}).doors[0]!.blocked;
	assert.equal(man("Primary", "Primary"), true);
	assert.equal(man("Secondary", "Primary"), undefined);
	assert.equal(man("Primary", "Secondary"), undefined);
	assert.equal(man("Primary", "Primary", "true"), undefined);
	// Andere Busse und unbekannte Zustände melden nichts.
	assert.equal(man("Primary", "Primary", "false", "DoorFrontOpenClose"), undefined);
	assert.equal(man("", "Primary"), undefined);
});

test("Mercedes: ein Schalter für beide Flügel, Seiten andersherum als beim MAN", () => {
	const locked = (State: string) =>
		read({
			Doors: [door("Door Front")],
			Buttons: [button("Door Lock", State, "DoorWingLockOff", "DoorWingLockLeft", "DoorWingLockRight")],
		}).doors[0]!.locked;
	assert.equal(locked("Primary"), undefined);
	assert.deepEqual(locked("Tertiary"), ["left"]);
	assert.deepEqual(locked("Secondary"), ["right"]);
});

test("Flügel: schnelles Schließen und Öffnen zeigt den neuen Stand", () => {
	const front = (memory: WingMemory, locked: Wing, travel: number) => {
		const controls = { doors: [{ on: true, events: [], travel, wings: [locked === "left" ? "right" : "left"] as Wing[] }] };
		memory.apply(controls, "bus");
		return controls.doors[0]!.wings;
	};
	// Die Tür läuft sichtbar zurück und wieder auf.
	const seen = new WingMemory();
	front(seen, "right", 0.5);
	assert.deepEqual(front(seen, "left", 0.2), ["left"]);
	assert.deepEqual(front(seen, "left", 0.4), ["right"]);
	// Zwei Tastendrücke zwischen zwei Abfragen.
	const pressed = new WingMemory();
	front(pressed, "right", 0.5);
	pressed.pressed(true);
	assert.deepEqual(front(pressed, "left", 0.5), ["left"]);
	pressed.pressed(true);
	assert.deepEqual(front(pressed, "left", 0.5), ["right"]);
});

test("Kneeling, Rampe und Licht wie im eCitaro", () => {
	const controls = read({
		Buttons: [
			button("Kneeling", "Primary", "KneelDown", "KneelUp", "None"),
			button("AutomaticKneeling", "false", "Pedestrians"),
			button("WheelchairRamp", "Primary", "ElectricRampIn", "ElectricRampOut", "None"),
			button("InteriorLightControl 1", "false", "TogglePassengersLight"),
			button("InteriorLightControl 2", "Primary", "InteriorLightDim", "InteriorLightBright", "None"),
			button("DriverLight", "false", "ToggleDriversLight"),
		],
		AllLamps: { "Interior Lights": 0, "Interior Lights Door1": 1, "InteriorLightDimmState LED": 0.3, "Driver Light": 1 },
	});
	assert.deepEqual(select(controls, "kneel"), { events: ["KneelDown"], hold: true, direction: "down", title: "Absenken" });
	assert.deepEqual(select(controls, "kneel", { kneel: "auto" }), { events: ["Pedestrians"], hold: true, on: false });
	assert.deepEqual(select(controls, "ramp", { ramp: "in" })!.events, ["ElectricRampIn"]);
	assert.deepEqual(select(controls, "light"), { events: ["TogglePassengersLight"], hold: true, on: false });
	assert.deepEqual(select(controls, "light", { light: "dim" }), { events: ["InteriorLightDim"], hold: true, on: false });
	assert.equal(select(controls, "driverlight")!.on, true);
	assert.equal(controls.reset, undefined);
});

test("MAN schaltet das Licht in Stufen und in beiden Decks", () => {
	const controls = read({
		Buttons: [
			button("InteriorLightLowerDeck", "Off", "LDPassengersLightUp", "LDPassengersLightDown", "TogglePassengersLight"),
			button("InteriorLightUpperDeck", "Off", "UDPassengersLightUp", "UDPassengersLightDown"),
		],
		AllLamps: { LightInteriorLowerDeck: 0, LightInteriorUpperDeck: 1 },
	});
	assert.deepEqual(select(controls, "light", { light: "bright" }), {
		events: ["LDPassengersLightUp", "UDPassengersLightUp"], hold: true, on: true, title: "Heller",
	});
	assert.equal(select(controls, "kneel"), undefined);
});

test("Haltewunsch zurücksetzen, wo der Bus es anbietet", () => {
	assert.deepEqual(read({ Buttons: [button("Reset Stop Request", "false", "ResetStopRequest")] }).reset, { events: ["ResetStopRequest"], hold: true });
});

test("Eine Rampentaste wechselt die Richtung und vergisst sie beim Buswechsel", () => {
	const memory = new ToggleMemory("ramp");
	const next = (vehicle: string) => {
		const controls = read({ Buttons: [button("WheelchairRamp", "Primary", "ElectricRampIn", "ElectricRampOut", "None")] });
		memory.apply(controls, vehicle);
		return select(controls, "ramp")!;
	};
	assert.deepEqual(next("a").events, ["ElectricRampOut"]);
	memory.moved("ElectricRampOut");
	assert.deepEqual(next("a").events, ["ElectricRampIn"]);
	assert.equal(next("a").title, "Rampe ein");
	assert.deepEqual(next("b").events, ["ElectricRampOut"]);
});

test("eCitaro: Die Rampentaste folgt der Lampe im Bus", () => {
	const ramp = (State1: number) => {
		const controls = read({
			Buttons: [button("WheelchairRamp", "Primary", "ElectricRampIn", "ElectricRampOut")],
			AllLamps: { "ButtonLight WheelchairRamp State1": State1, "ButtonLight WheelchairRamp State2": 0 },
		});
		const memory = new ToggleMemory("ramp");
		memory.apply(controls, "bus");
		return select(controls, "ramp")!;
	};
	assert.deepEqual([ramp(1).on, ramp(1).events], [true, ["ElectricRampIn"]]);
	assert.deepEqual([ramp(0).on, ramp(0).events], [false, ["ElectricRampOut"]]);
});

test("eCitaro: Absenken am Federweg, automatisches Kneeling an der Lampe", () => {
	const kneel = (left: number[], right: number[], Speed = 0, lamp = 1, State = "Off") => {
		const wheel = (Y: number) => (CurrentSuspension: number) => ({ CurrentSuspension, Location: { X: 0, Y, Z: 0 } });
		const controls = read({
			VehicleModel: "eCitybus",
			Speed,
			Wheels: [...left.map(wheel(-116)), ...right.map(wheel(116))],
			Buttons: [button("Kneeling", "Secondary", "KneelDown", "KneelUp"), button("Automatic Kneeling", State, "Pedestrians")],
			AllLamps: { "ButtonLight AutomaticKneeling": lamp },
		});
		return [select(controls, "kneel")!.on, select(controls, "kneel", { kneel: "auto" })!.on];
	};
	// Werte aus dem Spiel.
	assert.deepEqual(kneel([18.71, 19.45, 18.74], [20.31, 20.98, 20.16]), [true, true]);
	assert.deepEqual(kneel([18.04, 18.29, 17.54], [18.34, 18.05, 17.64], 0, 0, "On"), [false, false]);
	assert.equal(kneel([18.71, 19.45, 18.74], [20.31, 20.98, 20.16], 30)[0], false);
});

test("Eine Kneeling-Taste: senkt ab, hebt an, mit und ohne Meldung vom Bus", () => {
	const buttons = [button("Kneeling", "Primary", "KneelDown", "KneelUp")];
	const memory = new ToggleMemory("kneel");
	const next = () => {
		const controls = read({ Buttons: buttons });
		memory.apply(controls, "bus");
		return select(controls, "kneel")!.events;
	};
	assert.deepEqual(next(), ["KneelDown"]);
	memory.moved("KneelDown");
	assert.deepEqual(next(), ["KneelUp"]);
	// Das automatische Kneeling daneben ändert nichts an der Richtung.
	memory.moved("Pedestrians");
	assert.deepEqual(next(), ["KneelUp"]);
	// Meldet der Bus die Lage, zählt sie.
	const controls = read({ Buttons: buttons, AllLamps: { "LED Kneeling": 1 } });
	new ToggleMemory("kneel").apply(controls, "bus");
	assert.deepEqual(select(controls, "kneel")!.events, ["KneelUp"]);
});

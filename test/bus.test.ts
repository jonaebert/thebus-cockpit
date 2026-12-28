import assert from "node:assert/strict";
import { test } from "node:test";
import { pickVehicle, readBus } from "../src/bus.ts";

const request = (AllLamps: object, Doors?: object[]) => readBus({ AllLamps, Doors })?.stopRequest;

test("Haltewunsch wird unter jedem bekannten Lampennamen erkannt", () => {
	for (const name of ["LED StopRequest", "DB Stop Request", "Tacho Stop Request", "TachoStopRequest", "StopRequestSign"]) {
		assert.equal(request({ [name]: 1.0 }), "stop", name);
		assert.equal(request({ [name]: 0.0 }), "none", name);
	}
});

test("Haltewunsch: Rollstuhl geht vor, der Taster zum Zurücksetzen zählt nicht", () => {
	assert.equal(request({ "LED StopRequest": 1, LED_DashboardInfoStopRequestWheelChair: 1 }), "wheelchair");
	assert.equal(request({ TachoStopRequest: 0, ResetStopRequestButton: 1 }), "none");
	assert.equal(request({ "LED Stop Brake": 1 }), undefined);
});

test("Rollstuhlwunsch über den Schalter bei Bussen ohne eigene Lampe", () => {
	const bus = (State: string) => readBus({ AllLamps: { "DB Stop Request": 1 }, Buttons: [{ Name: "Wheelchair Request", State }] });
	assert.equal(bus("Secondary")?.stopRequest, "wheelchair");
	assert.equal(bus("Primary")?.stopRequest, "stop");
});

test("Haltewunsch an den Türen, Wahrheitswerte auch als Text", () => {
	assert.equal(request({}, [{ StopRequest: "false" }, { StopRequest: "true" }]), "stop");
	assert.equal(request({}, [{ StopRequest: "false" }]), "none");
});

test("Tempo und Limit", () => {
	assert.deepEqual(readBus({ Speed: -4.6, AllowedSpeed: 30.0 }), { speed: 4.6, limit: 30, stopRequest: undefined });
	assert.deepEqual(readBus({ Speed: "12.5", AllowedSpeed: 0 }), { speed: 12.5, stopRequest: undefined });
	assert.deepEqual(readBus({ Speed: null, AllowedSpeed: "" }), { stopRequest: undefined });
});

test("Ohne Fahrzeugdaten gibt es keinen Bus", () => {
	assert.equal(readBus(pickVehicle(undefined)), undefined);
	assert.equal(readBus(pickVehicle({})), undefined);
	assert.deepEqual(pickVehicle({ Speed: 1, Buttons: [{ Name: "Horn" }, { Name: "WheelchairRamp" }, null] } as object), {
		VehicleModel: undefined, Speed: 1, AllowedSpeed: undefined, Doors: undefined, AllLamps: undefined,
		Buttons: [{ Name: "WheelchairRamp" }],
	});
});

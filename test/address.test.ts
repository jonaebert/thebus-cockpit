import assert from "node:assert/strict";
import { test } from "node:test";
import { parseAddress } from "../src/address.ts";

test("Telemetrie-Adresse", () => {
	const cases: [unknown, string | undefined][] = [
		[undefined, "127.0.0.1:37337"],
		["  ", "127.0.0.1:37337"],
		["192.168.1.20", "192.168.1.20:37337"],
		["Spiele-PC:4000", "spiele-pc:4000"],
		[" http://192.168.1.20:80/ ", "192.168.1.20:80"],
		["[::1]:37337", "[::1]:37337"],
		["192.168.1.20:0", undefined],
		["192.168.1.20:70000", undefined],
		["999.1.1.1", undefined],
		["https://192.168.1.20", undefined],
		["name:pass@host", undefined],
		["host/pfad", undefined],
		["zwei worte", undefined],
		[42, undefined],
	];
	for (const [input, expected] of cases) assert.equal(parseAddress(input), expected, String(input));
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("Überall steht dieselbe Version", () => {
	const { version } = JSON.parse(read("package.json")) as { version: string };
	const lock = JSON.parse(read("package-lock.json")) as { version: string; packages: Record<string, { version: string }> };
	assert.equal(lock.version, version);
	assert.equal(lock.packages[""]!.version, version);
	assert.equal((JSON.parse(read("plugin/manifest.json")) as { Version: string }).Version, `${version}.0`);
	assert.equal(read("CHANGELOG.md").match(/^## (\S+)/m)?.[1], version);
});

// Läuft bei „npm version“: trägt die neue Version aus der package.json auch im Manifest ein.
import { readFileSync, writeFileSync } from "node:fs";

const file = new URL("../plugin/manifest.json", import.meta.url);
const manifest = readFileSync(file, "utf8");
// Elgato verlangt vier Stellen.
writeFileSync(file, manifest.replace(/("Version": ")[\d.]+"/, `$1${process.env.npm_package_version}.0"`));

// Baut den Plugin-Ordner und packt ihn als installierbare .streamDeckPlugin-Datei.
import { build } from "esbuild";
import { zipSync } from "fflate";
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { writeIcons } from "./icons.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const manifest = JSON.parse(readFileSync(join(root, "plugin/manifest.json"), "utf8"));
// Die Version steht in der package.json. Beim Release muss der Git-Tag dazu passen.
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`„${version}“ ist keine Version der Form 1.2.3`);
const tag = process.env.VERSION;
if (tag && tag !== version) throw new Error(`Der Tag „${tag}“ passt nicht zur Version ${version} in der package.json`);
// Elgato verlangt vier Stellen.
manifest.Version = `${version}.0`;

const folder = `${manifest.UUID}.sdPlugin`;
const target = join(root, "build", folder);
rmSync(join(root, "build"), { recursive: true, force: true });
rmSync(join(root, "dist"), { recursive: true, force: true });
cpSync(join(root, "plugin"), target, { recursive: true });
writeFileSync(join(target, "manifest.json"), JSON.stringify(manifest, null, "\t"));
// OpenDeck übernimmt unter Linux die Angaben aus dieser Datei und zeigt die Version dann mit drei Stellen.
const linux = JSON.parse(readFileSync(join(root, "plugin/manifest.linux.json"), "utf8"));
writeFileSync(join(target, "manifest.linux.json"), JSON.stringify({ Version: version, ...linux }, null, "\t"));
writeIcons(join(target, "images"));

await build({
	entryPoints: [join(root, "src/main.ts")],
	outfile: join(target, manifest.CodePath),
	bundle: true,
	platform: "node",
	target: "node20",
	format: "cjs",
	minifySyntax: true,
	legalComments: "inline",
	// Optionale native Beschleuniger von ws, werden nicht gebraucht.
	external: ["bufferutil", "utf-8-validate"],
});

// Ohne diese Datei würde eine package.json in einem übergeordneten Ordner das Modulformat bestimmen.
writeFileSync(join(target, "bin/package.json"), '{ "type": "commonjs" }\n');

mkdirSync(join(target, "licenses"), { recursive: true });
cpSync(join(root, "LICENSE"), join(target, "LICENSE"));
cpSync(join(root, "assets/fonts/OFL.txt"), join(target, "licenses/Barlow-OFL.txt"));
cpSync(join(root, "node_modules/ws/LICENSE"), join(target, "licenses/ws-MIT.txt"));

const files = readdirSync(target, { recursive: true, withFileTypes: true })
	.filter((entry) => entry.isFile())
	.map((entry) => join(entry.parentPath, entry.name))
	.sort();
const archive = Object.fromEntries(
	files.map((file) => [`${folder}/${relative(target, file).split(sep).join("/")}`, readFileSync(file)]),
);
mkdirSync(join(root, "dist"), { recursive: true });
const output = join(root, "dist", `thebus-cockpit-${version}.streamDeckPlugin`);
writeFileSync(output, zipSync(archive, { level: 9 }));
console.log(`${relative(root, output)} (${files.length} Dateien, ${Math.round(readFileSync(output).length / 1024)} KB)`);

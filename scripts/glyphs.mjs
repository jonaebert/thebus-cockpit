// Wandelt die Schriften in src/glyphs.json um (Vektorpfade, Breiten, Kerning).
import { readFileSync, writeFileSync } from "node:fs";
import opentype from "opentype.js";

const FACES = { display: "BarlowSemiCondensed-SemiBold.ttf", text: "BarlowCondensed-SemiBold.ttf" };
// Latein mit den Sonderzeichen der europäischen Sprachen, dazu Typografie.
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String.fromCodePoint(from + i));
const CHARS = [...range(0x20, 0x7e), ...range(0xa0, 0x17f), ..."–—‘’“”„…−ẞ"];

function load(file) {
	const bytes = readFileSync(new URL(`../assets/fonts/${file}`, import.meta.url));
	return opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
}

function convert(font) {
	const scale = 1000 / font.unitsPerEm;
	const available = CHARS.filter((c) => font.charToGlyphIndex(c) > 0);
	const glyphs = Object.fromEntries(
		available.map((c) => {
			const glyph = font.charToGlyph(c);
			return [c, [Math.round((glyph.advanceWidth ?? 0) * scale), glyph.getPath(0, 0, 1000).toPathData(0)]];
		}),
	);
	const kerning = {};
	const letters = available.filter((c) => /[\p{L}./-]/u.test(c) && c < "\u0100");
	for (const a of letters)
		for (const b of letters) {
			const value = Math.round(font.getKerningValue(font.charToGlyph(a), font.charToGlyph(b)) * scale);
			if (value) kerning[a + b] = value;
		}
	const digitWidth = Math.max(..."0123456789".split("").map((d) => glyphs[d][0]));
	return { digitWidth, glyphs, kerning };
}

const result = Object.fromEntries(Object.entries(FACES).map(([face, file]) => [face, convert(load(file))]));
const json = JSON.stringify(result);
writeFileSync(new URL("../src/glyphs.json", import.meta.url), json);
for (const [face, data] of Object.entries(result))
	console.log(`${face}: ${Object.keys(data.glyphs).length} Zeichen, ${Object.keys(data.kerning).length} Kerningpaare`);
console.log(`${Math.round(json.length / 1024)} KB`);

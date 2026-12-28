// Setzt Text als Vektorpfade. So sehen die Tasten auf jedem Rechner gleich aus,
// ohne dass eine Schrift installiert sein muss, und Textbreiten sind exakt bekannt.
import glyphs from "./glyphs.json" with { type: "json" };

export type Face = keyof typeof glyphs;
type Glyph = [advance: number, path: string];
interface FaceData {
	digitWidth: number;
	glyphs: Record<string, Glyph>;
	kerning: Record<string, number>;
}

const faces = glyphs as unknown as Record<Face, FaceData>;
/** Einheiten pro Geviert in glyphs.json. */
const EM = 1000;

function* place(text: string, face: Face): Generator<{ x: number; path: string; end: number }> {
	const data = faces[face];
	let x = 0;
	let previous = "";
	for (const char of text.normalize("NFC")) {
		const [advance, path] = data.glyphs[char] ?? data.glyphs["?"]!;
		if (/\d/.test(char)) {
			// Ziffern bekommen alle die gleiche Breite, damit laufende Zeiten nicht zappeln.
			yield { x: x + (data.digitWidth - advance) / 2, path, end: (x += data.digitWidth) };
		} else {
			x += data.kerning[previous + char] ?? 0;
			yield { x, path, end: (x += advance) };
		}
		previous = char;
	}
}

export function measure(text: string, face: Face, size: number): number {
	let end = 0;
	for (const glyph of place(text, face)) end = glyph.end;
	return (end * size) / EM;
}

export interface TextStyle {
	face: Face;
	size: number;
	fill: string;
	align?: "left" | "right";
}

export function drawText(text: string, x: number, baseline: number, style: TextStyle): string {
	const left = style.align === "right" ? x - measure(text, style.face, style.size) : x;
	const scale = style.size / EM;
	let body = "";
	for (const glyph of place(text, style.face)) {
		if (glyph.path) body += `<path transform="translate(${Math.round(glyph.x)})" d="${glyph.path}"/>`;
	}
	return `<g fill="${style.fill}" transform="translate(${left.toFixed(1)} ${baseline.toFixed(1)}) scale(${scale})">${body}</g>`;
}

/** Größte Schrift, bei der `text` in eine Zeile passt. */
export function fitLine(text: string, face: Face, width: number, maxSize: number): number {
	return Math.min(maxSize, (maxSize * width) / Math.max(1, measure(text, face, maxSize)));
}

function wrap(text: string, face: Face, size: number, width: number): string[] {
	// Umbruch nach Leerzeichen, Schrägstrich und Bindestrich, die Zeichen bleiben stehen.
	const parts = text.match(/[^\s/-]*[/-]+|[^\s/-]+\s*|\s+/g) ?? [text];
	const lines: string[] = [];
	let line = "";
	for (const part of parts) {
		if (line && measure((line + part).trimEnd(), face, size) > width) {
			lines.push(line.trimEnd());
			line = part.trimStart();
		} else line += part;
	}
	if (line.trim()) lines.push(line.trimEnd());
	return lines;
}

function shorten(line: string, face: Face, size: number, width: number): string {
	let text = line;
	while (text && measure(`${text}…`, face, size) > width) text = text.slice(0, -1).trimEnd();
	return `${text}…`;
}

export interface Block {
	size: number;
	lines: string[];
}

/** Bricht `text` um und wählt die größte Schrift, bei der alles in Breite und Höhe passt. */
export function fitBlock(
	text: string,
	face: Face,
	box: { width: number; height: number; maxSize: number; minSize: number; leading: number },
): Block {
	const { width, height, maxSize, minSize, leading } = box;
	for (let size = maxSize; size >= minSize; size--) {
		const lines = wrap(text, face, size, width);
		const fits = lines.length * size * leading <= height && lines.every((l) => measure(l, face, size) <= width);
		if (fits) return { size, lines };
	}
	const all = wrap(text, face, minSize, width);
	const count = Math.max(1, Math.floor(height / (minSize * leading)));
	const lines = all.slice(0, count).map((l, i) => {
		const cut = (i === count - 1 && all.length > count) || measure(l, face, minSize) > width;
		return cut ? shorten(l, face, minSize, width) : l;
	});
	return { size: minSize, lines };
}

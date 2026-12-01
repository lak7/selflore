/**
 * Terminal styling for the human-facing CLI (`selflore …`). No dependencies.
 *
 * Only `cli.ts` and `init.ts` use this. Hooks and `sl` print text that Claude reads, so they stay plain.
 * Colour goes to a real terminal only, never when NO_COLOR is set, and steps down from 24-bit to
 * 256 colours to the basic 16, so piped output is clean and old terminals still get a readable mark.
 */

/** 0 = no colour, 1 = basic 16, 2 = 256 colours, 3 = 24-bit. */
export type ColorLevel = 0 | 1 | 2 | 3;
type RGB = readonly [number, number, number];

export interface UiEnv {
  env?: Record<string, string | undefined>;
  isTTY?: boolean;
  columns?: number;
}

export function colorLevel({ env = process.env, isTTY = !!process.stdout.isTTY }: UiEnv = {}): ColorLevel {
  if ("NO_COLOR" in env) return 0;
  const force = env.FORCE_COLOR;
  if (force !== undefined) {
    if (force === "0" || force === "false") return 0;
    return force === "3" ? 3 : force === "2" ? 2 : 1;
  }
  if (!isTTY || env.TERM === "dumb") return 0;
  if (/truecolor|24bit/i.test(env.COLORTERM ?? "")) return 3;
  return /256/.test(env.TERM ?? "") ? 2 : 1;
}

// ANSI Shadow, six rows a letter. Kept per letter so the word is readable here and checkable in a test.
const GLYPHS: Record<string, string[]> = {
  s: ["███████╗", "██╔════╝", "███████╗", "╚════██║", "███████║", "╚══════╝"],
  e: ["███████╗", "██╔════╝", "█████╗  ", "██╔══╝  ", "███████╗", "╚══════╝"],
  l: ["██╗     ", "██║     ", "██║     ", "██║     ", "███████╗", "╚══════╝"],
  f: ["███████╗", "██╔════╝", "█████╗  ", "██╔══╝  ", "██║     ", "╚═╝     "],
  o: [" ██████╗ ", "██╔═══██╗", "██║   ██║", "██║   ██║", "╚██████╔╝", " ╚═════╝ "],
  r: ["██████╗ ", "██╔══██╗", "██████╔╝", "██╔══██╗", "██║  ██║", "╚═╝  ╚═╝"],
};

/** The big wordmark, one string per row, every row the same width. */
export const WORDMARK: string[] = [0, 1, 2, 3, 4, 5].map((row) =>
  Array.from("selflore", (c) => GLYPHS[c]![row]!).join(""),
);

/** Columns the banner needs: the wordmark plus its left margin. */
export const BANNER_WIDTH = WORDMARK[0]!.length + 4;

export const TAGLINE = "your agent wrote it, selflore remembers why";

/**
 * The wordmark's colours, left to right: the notes page's indigo accent over "self", then its heat
 * scale (amber up to the red of a stuck note) over "lore". All mid-tones, so the word holds on a
 * light terminal as well as a dark one.
 */
const WORD: RGB[] = [
  [129, 140, 248],
  [150, 150, 220],
  [236, 160, 60],
  [248, 118, 48],
  [255, 92, 66],
];
const ACCENT: RGB = [129, 140, 248];
const AMBER: RGB = [232, 150, 50];
const GREEN: RGB = [52, 199, 142];

function sample(stops: RGB[], t: number): RGB {
  const seg = Math.min(1, Math.max(0, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(seg));
  const f = seg - i;
  const a = stops[i]!;
  const b = stops[i + 1]!;
  return [0, 1, 2].map((k) => Math.round(a[k]! + (b[k]! - a[k]!) * f)) as unknown as RGB;
}

/** Nearest entry in the 6×6×6 colour cube of a 256-colour terminal. */
function cube([r, g, b]: RGB): number {
  // The cube's levels are 0, 95, 135, 175, 215, 255.
  const step = (v: number): number => (v < 48 ? 0 : Math.max(1, Math.round((v - 55) / 40)));
  return 16 + 36 * step(r) + 6 * step(g) + step(b);
}

export interface Ui {
  level: ColorLevel;
  bold(s: string): string;
  dim(s: string): string;
  accent(s: string): string;
  amber(s: string): string;
  green(s: string): string;
  /** Text in the wordmark's colours, indigo into heat, one step per character. */
  wordmark(s: string): string;
  symbols: { ok: string; spark: string; warn: string; dot: string };
  /** The big wordmark with the tagline and version; a one-line mark when the terminal is too narrow. */
  banner(version?: string): string;
  /** The one-line header for everyday commands: "✦  selflore  notes". */
  header(label?: string): string;
  /** A command and what it does, as one aligned row of the help. */
  row(command: string, description: string, width?: number): string;
  /** Put a command's result under its header. Returned unchanged when the output isn't a terminal. */
  frame(label: string, body: string): string;
}

export function createUi(opts: UiEnv = {}): Ui {
  const isTTY = opts.isTTY ?? !!process.stdout.isTTY;
  const level = colorLevel({ env: opts.env, isTTY });
  const columns = opts.columns ?? process.stdout.columns ?? (Number((opts.env ?? process.env).COLUMNS) || 0);

  const sgr = (open: string, close: number) => (s: string) => (level ? `\x1b[${open}m${s}\x1b[${close}m` : s);
  /** The escape that sets the text colour, at whatever depth this terminal has. */
  const fg = (c: RGB, basic: number): string => (level === 3 ? `38;2;${c[0]};${c[1]};${c[2]}` : level === 2 ? `38;5;${cube(c)}` : String(basic));
  const ink = (c: RGB, basic: number) => sgr(fg(c, basic), 39);

  const bold = sgr("1", 22);
  const dim = sgr("2", 22);
  const accent = ink(ACCENT, 94);
  const amber = ink(AMBER, 33);
  const green = ink(GREEN, 32);

  /** Colour each character by its column: indigo at the left, the hottest red at column `span`. */
  function gradient(s: string, span = s.length): string {
    if (!level) return s;
    let out = "\x1b[1m";
    let last = "";
    Array.from(s).forEach((ch, i) => {
      if (ch !== " ") {
        const t = span <= 1 ? 0 : i / (span - 1);
        // With only 16 colours the word still splits the same way: blue "self", then yellow into red.
        const code = fg(sample(WORD, t), t < 0.42 ? 94 : t < 0.8 ? 33 : 91);
        if (code !== last) out += `\x1b[${code}m`;
        last = code;
      }
      out += ch;
    });
    return `${out}\x1b[39m\x1b[22m`;
  }

  const symbols = { ok: green("✓"), spark: amber("✦"), warn: amber("!"), dot: dim("·") };
  const wide = columns === 0 || columns >= BANNER_WIDTH;

  function banner(version?: string): string {
    const width = WORDMARK[0]!.length;
    const mark = wide
      ? WORDMARK.map((line) => `  ${gradient(line.trimEnd(), width)}`).join("\n")
      : `  ${gradient("✦  s e l f l o r e")}`;
    const tail = version ? `  ${symbols.dot}  ${dim(`v${version}`)}` : "";
    return `\n${mark}\n     ${dim(TAGLINE)}${tail}\n`;
  }

  function header(label?: string): string {
    return `  ${symbols.spark}  ${gradient("selflore")}${label ? `  ${dim(label)}` : ""}`;
  }

  function row(command: string, description: string, width = 30): string {
    return `    ${accent(command.padEnd(width))}${dim(description)}`;
  }

  function frame(label: string, body: string): string {
    if (!isTTY) return body;
    const lines = body.split("\n");
    // A short result sits under the name; a long listing keeps nearly the full width.
    const pad = lines.length <= 6 ? "     " : "  ";
    return `\n${header(label)}\n\n${lines.map((l) => (l ? pad + l : l)).join("\n")}\n`;
  }

  return { level, bold, dim, accent, amber, green, wordmark: gradient, symbols, banner, header, row, frame };
}

/** Strip colour codes, for measuring or comparing what was printed. */
export function plain(s: string): string {
  return s.replace(/\x1b\[[0-9;]*m/g, "");
}

import { describe, expect, it } from "vitest";
import { BANNER_WIDTH, colorLevel, createUi, plain, TAGLINE, WORDMARK } from "../src/lib/ui.js";

const truecolor = { isTTY: true, env: { COLORTERM: "truecolor", TERM: "xterm-256color" } };

describe("colorLevel", () => {
  it("gives no colour to a pipe, a dumb terminal, or when NO_COLOR is set", () => {
    expect(colorLevel({ isTTY: false, env: { COLORTERM: "truecolor" } })).toBe(0);
    expect(colorLevel({ isTTY: true, env: { TERM: "dumb" } })).toBe(0);
    expect(colorLevel({ isTTY: true, env: { NO_COLOR: "", COLORTERM: "truecolor", FORCE_COLOR: "3" } })).toBe(0);
  });

  it("steps down with what the terminal says it can show", () => {
    expect(colorLevel(truecolor)).toBe(3);
    expect(colorLevel({ isTTY: true, env: { TERM: "xterm-256color" } })).toBe(2);
    expect(colorLevel({ isTTY: true, env: { TERM: "xterm" } })).toBe(1);
  });

  it("lets FORCE_COLOR turn colour on for a pipe, or off for a terminal", () => {
    expect(colorLevel({ isTTY: false, env: { FORCE_COLOR: "3" } })).toBe(3);
    expect(colorLevel({ isTTY: false, env: { FORCE_COLOR: "1" } })).toBe(1);
    expect(colorLevel({ isTTY: true, env: { FORCE_COLOR: "0", COLORTERM: "truecolor" } })).toBe(0);
  });
});

describe("wordmark", () => {
  it("is six rows of the same width", () => {
    expect(WORDMARK).toHaveLength(6);
    expect(new Set(WORDMARK.map((l) => l.length)).size).toBe(1);
    expect(BANNER_WIDTH).toBe(WORDMARK[0]!.length + 4);
  });
});

describe("banner", () => {
  it("is plain text with no colour, with the tagline and the version under the wordmark", () => {
    const out = createUi({ isTTY: false, env: {} }).banner("1.2.3");
    expect(out).not.toContain("\x1b");
    const lines = out.split("\n");
    expect(lines.slice(1, 7)).toEqual(WORDMARK.map((l) => `  ${l.trimEnd()}`));
    expect(lines[7]).toBe(`     ${TAGLINE}  ·  v1.2.3`);
  });

  it("leaves the version out when there is none", () => {
    expect(createUi({ isTTY: false, env: {} }).banner()).toContain(`     ${TAGLINE}\n`);
  });

  it("prints the same characters at every colour depth", () => {
    const text = createUi({ isTTY: false, env: {} }).banner("1.2.3");
    for (const env of [{ COLORTERM: "truecolor" }, { TERM: "xterm-256color" }, { TERM: "xterm" }]) {
      const out = createUi({ isTTY: true, env }).banner("1.2.3");
      expect(out).toContain("\x1b[");
      expect(plain(out)).toBe(text);
    }
  });

  it("runs from the indigo accent to the hottest red across the word", () => {
    const row = createUi(truecolor).banner().split("\n")[1]!;
    expect(row).toContain("\x1b[38;2;129;140;248m");
    expect(row).toContain("\x1b[38;2;255;92;66m");
    expect(row.endsWith("\x1b[39m\x1b[22m")).toBe(true);
  });

  it("falls back to a one-line mark in a narrow terminal", () => {
    const out = plain(createUi({ ...truecolor, columns: BANNER_WIDTH - 1 }).banner("1.2.3"));
    expect(out).toContain("✦  s e l f l o r e");
    expect(out).not.toContain("█");
    expect(plain(createUi({ ...truecolor, columns: BANNER_WIDTH }).banner())).toContain("█");
  });
});

describe("frame", () => {
  it("leaves piped output exactly as the command returned it", () => {
    expect(createUi({ isTTY: false, env: {} }).frame("notes", "opened http://127.0.0.1:1/")).toBe("opened http://127.0.0.1:1/");
  });

  it("puts a short result under the command's header in a terminal", () => {
    const out = plain(createUi(truecolor).frame("focus", "global focus:  mixed\nrepo:  design"));
    expect(out).toBe("\n  ✦  selflore  focus\n\n     global focus:  mixed\n     repo:  design\n");
  });

  it("gives a long listing a small margin and keeps its blank lines empty", () => {
    const body = Array.from({ length: 8 }, (_, i) => (i === 3 ? "" : `line ${i}`)).join("\n");
    const lines = plain(createUi(truecolor).frame("notes", body)).split("\n");
    expect(lines[3]).toBe("  line 0");
    expect(lines[6]).toBe("");
  });
});

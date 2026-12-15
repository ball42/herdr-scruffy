// Finds the strings in a mod that name Claude, for tests/agent-words.test.js (an
// overlay runs the same check on its own mods).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

// A "/" after one of these starts a regex, not a division.
const BEFORE_REGEX = /(?:^|[(,=:[!&|?{};+\-*%<>~^]|\b(?:return|typeof|case|in|of))\s*$/;

/** Every string and template piece in JS `source`, comments and regexes left out: [{line, text}]. */
export function strings(source) {
  const out = [];
  const lineAt = (i) => source.slice(0, i).split("\n").length;
  let i = 0;
  let code = ""; // the code so far, literals as "", to tell a regex from a division
  // Reads code until an unmatched "}" (the end of a template's ${}) or the end of the file.
  const readCode = () => {
    let depth = 0;
    while (i < source.length) {
      const c = source[i];
      if (c === "/" && source[i + 1] === "/") { while (i < source.length && source[i] !== "\n") i++; continue; }
      if (c === "/" && source[i + 1] === "*") { const end = source.indexOf("*/", i + 2); i = end < 0 ? source.length : end + 2; continue; }
      if (c === '"' || c === "'") { readQuoted(c); continue; }
      if (c === "`") { readTemplate(); continue; }
      if (c === "/" && BEFORE_REGEX.test(code.slice(-40))) { readRegex(); continue; }
      if (c === "{") depth++;
      if (c === "}" && depth-- === 0) return;
      code += c;
      i++;
    }
  };
  const readQuoted = (q) => {
    const from = ++i;
    while (i < source.length && source[i] !== q) i += source[i] === "\\" ? 2 : 1;
    out.push({ line: lineAt(from), text: source.slice(from, i++) });
    code += '""';
  };
  const readRegex = () => {
    let set = false;
    for (i++; i < source.length && source[i] !== "\n"; i++) {
      if (source[i] === "\\") i++;
      else if (source[i] === "[") set = true;
      else if (source[i] === "]") set = false;
      else if (source[i] === "/" && !set) break;
    }
    i++;
    code += '""';
  };
  const readTemplate = () => {
    let from = ++i;
    while (i < source.length && source[i] !== "`") {
      if (source[i] === "\\") { i += 2; continue; }
      if (source[i] === "$" && source[i + 1] === "{") {
        out.push({ line: lineAt(from), text: source.slice(from, i) });
        i += 2;
        code += "(";
        readCode();
        code += ")";
        from = ++i;
        continue;
      }
      i++;
    }
    out.push({ line: lineAt(from), text: source.slice(from, i++) });
    code += '""';
  };
  while (i < source.length) { readCode(); i++; }
  return out;
}

const files = (dir) => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? files(p) : [p];
});

/** The strings naming Claude in the mods under `dir`, and mod.json lines that do: [{file, line, text}]. */
export function claudeStrings(dir) {
  return files(dir).filter((p) => /\.js$|mod\.json$/.test(p)).flatMap((p) => {
    const source = readFileSync(p, "utf8");
    const found = p.endsWith(".json") ? source.split("\n").map((text, n) => ({ line: n + 1, text: text.trim() })) : strings(source);
    return found.filter((s) => /\bClaudes?\b/.test(s.text)).map((s) => ({ file: relative(dir, p), ...s }));
  });
}

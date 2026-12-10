/**
 * WCAG 2.1 contrast check for the Contexta theme tokens.
 *
 * Reads the token blocks from src/app/globals.css so the check can never drift
 * from the shipped values, composites translucent tokens over their base, and
 * fails with a non-zero exit code when a pair misses its target ratio.
 *
 * Run with: pnpm --filter @contexta/web test:contrast
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const css = readFileSync(path.join(root, "src/app/globals.css"), "utf8");

function readBlock(selector) {
  const start = css.indexOf(selector);
  if (start === -1) throw new Error(`Missing token block: ${selector}`);
  const open = css.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === "{") depth += 1;
    else if (css[i] === "}") {
      depth -= 1;
      if (depth === 0) return css.slice(open + 1, i);
    }
  }
  throw new Error(`Unclosed token block: ${selector}`);
}

function readTokens(block) {
  const tokens = {};
  for (const match of block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    tokens[match[1]] = match[2].trim();
  }
  return tokens;
}

const themes = {
  dark: readTokens(readBlock(':root,\n:root[data-theme="dark"]')),
  light: readTokens(readBlock(':root[data-theme="light"]')),
};

function parseColor(value, theme) {
  let input = value.trim();
  const varMatch = input.match(/^var\((--[\w-]+)\)$/);
  if (varMatch) return parseColor(themes[theme][varMatch[1]], theme);

  const hex = input.match(/^#([0-9a-f]{3,8})$/i);
  if (hex) {
    let digits = hex[1];
    if (digits.length === 3) digits = [...digits].map((d) => d + d).join("");
    if (digits.length === 6) digits += "ff";
    return {
      r: parseInt(digits.slice(0, 2), 16),
      g: parseInt(digits.slice(2, 4), 16),
      b: parseInt(digits.slice(4, 6), 16),
      a: parseInt(digits.slice(6, 8), 16) / 255,
    };
  }

  const rgb = input.match(/^rgba?\(([^)]+)\)$/i);
  if (rgb) {
    const parts = rgb[1].split(/[,/]/).map((part) => part.trim()).filter(Boolean);
    const channel = (part) =>
      part.endsWith("%") ? (parseFloat(part) / 100) * 255 : parseFloat(part);
    return {
      r: channel(parts[0]),
      g: channel(parts[1]),
      b: channel(parts[2]),
      a: parts[3] === undefined ? 1 : parts[3].endsWith("%") ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]),
    };
  }

  throw new Error(`Unsupported color: ${value}`);
}

function over(top, base) {
  const alpha = top.a + base.a * (1 - top.a);
  if (alpha === 0) return { r: 0, g: 0, b: 0, a: 1 };
  return {
    r: (top.r * top.a + base.r * base.a * (1 - top.a)) / alpha,
    g: (top.g * top.a + base.g * base.a * (1 - top.a)) / alpha,
    b: (top.b * top.a + base.b * base.a * (1 - top.a)) / alpha,
    a: alpha,
  };
}

function luminance({ r, g, b }) {
  const channel = (value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function ratio(fg, bg) {
  const a = luminance(fg);
  const b = luminance(bg);
  const [light, dark] = a > b ? [a, b] : [b, a];
  return (light + 0.05) / (dark + 0.05);
}

const surface = (theme, name) => parseColor(`var(--${name})`, theme);

const PAIRS = [
  ["--text", "--bg", 4.5],
  ["--text", "--surface", 4.5],
  ["--text", "--surface-2", 4.5],
  ["--text", "--user-bubble", 4.5],
  ["--text-muted", "--bg", 4.5],
  ["--text-muted", "--surface", 4.5],
  ["--text-muted", "--surface-2", 4.5],
  ["--accent-text", "--bg", 4.5],
  ["--accent-text", "--surface", 4.5],
  ["--accent-text", "--surface-2", 4.5],
  ["--success", "--surface", 4.5],
  ["--danger", "--surface", 4.5],
  ["--warning", "--surface", 4.5],
  ["--danger-text", "--danger-soft", 4.5],
  // Success on its tint is an icon (non-text UI), so 3:1 applies.
  ["--success", "--success-soft", 3],
  ["--warning", "--warning-soft", 4.5],
  ["--text", "--danger-soft", 4.5],
  ["--text", "--warning-soft", 4.5],
  ["--code-fg", "--code-bg", 4.5],
  ["--web-label", "--web-bg", 4.5],
  ["--text", "--web-bg", 4.5],
  ["--accent-text", "--accent-soft", 4.5],
  ["--text", "--accent-soft", 4.5],
  // White button label on the filled accent.
  ["--primary-foreground-hsl", "--accent-strong", 4.5],
  // Non-text UI: focus ring and accent edges.
  ["--accent", "--bg", 3],
  ["--focus-ring", "--bg", 3],
];

function hslToRgb(value) {
  const [h, s, l] = value.split(/\s+/).map(parseFloat);
  const sat = s / 100;
  const light = l / 100;
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = light - c / 2;
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255, a: 1 };
}

function foreground(theme, token) {
  if (token === "--primary-foreground-hsl") {
    return hslToRgb(themes[theme]["--primary-foreground"]);
  }
  return surface(theme, token.slice(2));
}

function background(theme, token) {
  if (token === "--primary-foreground-hsl") {
    return surface(theme, "surface");
  }
  const value = surface(theme, token.slice(2));
  if (value.a < 1) {
    // Translucent token: composite over the page background.
    return over(value, surface(theme, "bg"));
  }
  return value;
}

let failures = 0;
for (const theme of Object.keys(themes)) {
  console.log(`\n${theme === "dark" ? "Dark" : "Light"} theme`);
  for (const [fgToken, bgToken, target] of PAIRS) {
    const fg = foreground(theme, fgToken);
    const bg = background(theme, bgToken);
    const value = ratio(over(fg, bg), bg);
    const ok = value >= target;
    if (!ok) failures += 1;
    console.log(
      `${ok ? "PASS" : "FAIL"}  ${value.toFixed(2).padStart(5)}:1  ${fgToken} on ${bgToken} (min ${target})`,
    );
  }
}

if (failures > 0) {
  console.error(`\n${failures} contrast pair(s) below target.`);
  process.exit(1);
}
console.log(`\nAll ${PAIRS.length * 2} contrast pairs meet WCAG AA.`);

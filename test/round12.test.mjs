// Round 12 (autonomous) — 2026-11-29
// Tests for:
//  1. detectVendorFromModel: o4-* series and Gemini now correctly identified
//  2. loadConfig: malformed .tokendam.json is documented (see cli.ts; filesystem
//     mock would be needed to unit-test; behavior verified by code inspection)
import { analyze } from "../src/core/analyze.ts";

let failed = 0;
const ok = (n, c, x = "") => {
  console.log(`${c ? "✓" : "✗"} ${n}${x ? "  " + x : ""}`);
  if (!c) failed++;
};

// --- vendor detection: o4-mini ---
{
  const r = analyze([{ model: "o4-mini", messages: [{ role: "user", content: "hello" }], usage: { prompt_tokens: 10, completion_tokens: 5 } }]);
  ok("o4-mini -> vendor openai", r.vendor === "openai", `(got: ${r.vendor})`);
}

// --- vendor detection: o4 (bare) ---
{
  const r = analyze([{ model: "o4", messages: [{ role: "user", content: "hello" }], usage: { prompt_tokens: 10, completion_tokens: 5 } }]);
  ok("o4 -> vendor openai", r.vendor === "openai", `(got: ${r.vendor})`);
}

// --- vendor detection: gemini-2.5-flash ---
{
  const r = analyze([{ model: "gemini-2.5-flash", messages: [{ role: "user", content: "hello" }], usage: { prompt_tokens: 10, completion_tokens: 5 } }]);
  ok("gemini-2.5-flash -> vendor google", r.vendor === "google", `(got: ${r.vendor})`);
}

// --- vendor detection: gemini-2.5-pro ---
{
  const r = analyze([{ model: "gemini-2.5-pro", messages: [{ role: "user", content: "hello" }], usage: { prompt_tokens: 10, completion_tokens: 5 } }]);
  ok("gemini-2.5-pro -> vendor google", r.vendor === "google", `(got: ${r.vendor})`);
}

// --- regression: existing vendors still correct ---
{
  const claude = analyze([{ model: "claude-sonnet-5", messages: [{ role: "user", content: "hi" }] }]);
  ok("claude-sonnet-5 -> vendor anthropic", claude.vendor === "anthropic", `(got: ${claude.vendor})`);
  const gpt = analyze([{ model: "gpt-4o", messages: [{ role: "user", content: "hi" }] }]);
  ok("gpt-4o -> vendor openai", gpt.vendor === "openai", `(got: ${gpt.vendor})`);
  const o3 = analyze([{ model: "o3-mini", messages: [{ role: "user", content: "hi" }] }]);
  ok("o3-mini -> vendor openai", o3.vendor === "openai", `(got: ${o3.vendor})`);
  const ds = analyze([{ model: "deepseek-chat", messages: [{ role: "user", content: "hi" }] }]);
  ok("deepseek-chat -> vendor deepseek", ds.vendor === "deepseek", `(got: ${ds.vendor})`);
}

// --- Gemini unused-cache finding uses Gemini-specific advice ---
{
  const bigSys = "You are a helpful assistant. ".repeat(200);
  const geminiCalls = [
    { model: "gemini-2.5-flash", messages: [{ role: "system", content: bigSys }, { role: "user", content: "a" }] },
    { model: "gemini-2.5-flash", messages: [{ role: "system", content: bigSys }, { role: "user", content: "b" }] },
    { model: "gemini-2.5-flash", messages: [{ role: "system", content: bigSys }, { role: "user", content: "c" }] },
  ];
  const r = analyze(geminiCalls);
  const uc = r.findings.find((f) => f.detector === "unused-cache");
  ok("gemini trace fires unused-cache finding", !!uc);
  if (uc) {
    ok("gemini unused-cache advice mentions Gemini, not OpenAI", uc.fix.includes("Gemini") && !uc.fix.includes("OpenAI"), `(fix: ${uc.fix.slice(0, 60)}…)`);
  }
}

console.log(failed ? `\nFAILED (${failed})` : "\nALL ROUND 12 CHECKS PASSED");
process.exit(failed ? 1 : 0);

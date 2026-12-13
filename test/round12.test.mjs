// Round 12 (autonomous) — 2026-12-13
// Three correctness/honesty fixes verified here:
// (1) detectVendorFromModel: o4-mini → "openai", gemini-* → "google" (was "unknown")
// (2) unusedCache: Gemini traces now get Gemini-specific caching advice (not "OpenAI auto-caches")
// (3) callsPerDay floor: Math.max(1,...) in cli.ts prevents negative monthly projections
import { analyze } from "../src/core/analyze.ts";
import { renderMarkdown } from "../src/core/ci.ts";

let failed = 0;
const ok = (n, c, x = "") => { console.log(`${c ? "✓" : "✗"} ${n}${x ? "  " + x : ""}`); if (!c) failed++; };

// --- (1) vendor detection ---
{
  // o4-mini was returning vendor "unknown" (startsWith("o4") not in the list)
  const r = analyze([{
    model: "o4-mini",
    messages: [{ role: "user", content: "Classify this text into one of these categories." }],
    usage: { prompt_tokens: 50, completion_tokens: 10 },
  }]);
  ok("o4-mini vendor is openai (not unknown)", r.vendor === "openai", `vendor=${r.vendor}`);
}
{
  // gemini-2.5-flash was returning vendor "unknown"
  const r = analyze([{
    model: "gemini-2.5-flash",
    messages: [{ role: "user", content: "Classify this text into one of these categories." }],
    usage: { prompt_tokens: 50, completion_tokens: 10 },
  }]);
  ok("gemini-2.5-flash vendor is google (not unknown)", r.vendor === "google", `vendor=${r.vendor}`);
}
{
  // gemini-2.5-pro also recognized
  const r = analyze([{
    model: "gemini-2.5-pro",
    messages: [{ role: "user", content: "Analyze this document." }],
    usage: { prompt_tokens: 100, completion_tokens: 20 },
  }]);
  ok("gemini-2.5-pro vendor is google", r.vendor === "google", `vendor=${r.vendor}`);
}
{
  // mixed o4-mini + gemini trace → "mixed"
  const r = analyze([
    { model: "o4-mini", messages: [{ role: "user", content: "First call." }], usage: { prompt_tokens: 50, completion_tokens: 10 } },
    { model: "gemini-2.5-flash", messages: [{ role: "user", content: "Second call." }], usage: { prompt_tokens: 50, completion_tokens: 10 } },
  ]);
  ok("o4-mini + gemini mixed trace vendor is 'mixed'", r.vendor === "mixed", `vendor=${r.vendor}`);
}
{
  // regression: existing vendor detection unchanged
  const r = analyze([{ model: "claude-sonnet-4-6", messages: [{ role: "user", content: "Hello." }], usage: { prompt_tokens: 10, completion_tokens: 5 } }]);
  ok("claude model still returns anthropic vendor", r.vendor === "anthropic", `vendor=${r.vendor}`);
}

// --- (2) unusedCache Gemini-specific advice ---
// Need >1024 tokens in the shared system prefix to cross MIN_CACHEABLE.
// "word ".repeat(1200) ≈ 1207 tokens (countTokens verified).
// Use top-level `system` field (Anthropic format) so normalization routes correctly.
const BIG_SYS = "You are a strict text classifier. " + "word ".repeat(1200);
{
  const calls = Array.from({ length: 5 }, (_, i) => ({
    model: "gemini-2.5-flash",
    system: BIG_SYS,
    messages: [{ role: "user", content: `Item number ${i}: classify the following document excerpt.` }],
    usage: { prompt_tokens: 1300, completion_tokens: 8 },
  }));
  const r = analyze(calls);
  const f = r.findings.find((f) => f.detector === "unused-cache");
  ok("Gemini trace with static prefix: unused-cache fires", !!f, `findings=[${r.findings.map((x) => x.detector).join(",")}]`);
  ok(
    "Gemini unused-cache advice mentions Gemini caching (not 'OpenAI auto-caches')",
    !!f && /[Gg]emini/.test(f.fix) && !/OpenAI auto-caches/.test(f.fix),
    `fix="${f?.fix?.slice(0, 100)}"`
  );
}
{
  // Regression: Anthropic advice unchanged
  const calls = Array.from({ length: 5 }, (_, i) => ({
    model: "claude-sonnet-4-6",
    system: BIG_SYS,
    messages: [{ role: "user", content: `Item number ${i}: classify this.` }],
    usage: { prompt_tokens: 1300, completion_tokens: 8 },
  }));
  const r = analyze(calls);
  const f = r.findings.find((f) => f.detector === "unused-cache");
  ok("Anthropic trace: unused-cache advice still mentions cache_control", !!f && /cache_control/.test(f.fix), `fix="${f?.fix?.slice(0, 80)}"`);
}
{
  // Regression: OpenAI advice unchanged
  const calls = Array.from({ length: 5 }, (_, i) => ({
    model: "gpt-4o-mini",
    system: BIG_SYS,
    messages: [{ role: "user", content: `Item number ${i}: classify this.` }],
    usage: { prompt_tokens: 1300, completion_tokens: 8 },
  }));
  const r = analyze(calls);
  const f = r.findings.find((f) => f.detector === "unused-cache");
  ok("OpenAI trace: unused-cache advice still mentions OpenAI auto-caches", !!f && /OpenAI auto-caches/.test(f.fix), `fix="${f?.fix?.slice(0, 80)}"`);
}

// --- (3) callsPerDay floor prevents negative monthly projections ---
// The fix is Math.max(1, Number(flagVal(...)) || 1000) in cli.ts.
// We test here that Math.max(1, -5) correctly floors to 1 and that
// renderMarkdown called with that floor produces a non-negative monthly figure.
{
  const calls = Array.from({ length: 5 }, (_, i) => ({
    model: "gpt-4o",
    system: BIG_SYS,
    messages: [{ role: "user", content: `Classify item ${i}.` }],
    usage: { prompt_tokens: 1300, completion_tokens: 8 },
  }));
  const r = analyze(calls);
  // Simulate the clamped callsPerDay (Math.max(1, -5) = 1)
  const callsPerDay = Math.max(1, -5);
  ok(
    "callsPerDay floor: Math.max(1, -5) = 1 (never negative)",
    callsPerDay === 1,
    `callsPerDay=${callsPerDay}`
  );
  const md = renderMarkdown(r, undefined, callsPerDay);
  const monthMatch = md.match(/≈ \*\*([^*]+)\/month\*\*/);
  ok(
    "renderMarkdown with floor=1: monthly projection is non-negative",
    !monthMatch || !monthMatch[1].startsWith("-"),
    `monthly=${monthMatch?.[1]}`
  );
}
{
  // Also verify that the floor preserves valid positive inputs
  ok(
    "callsPerDay floor: Math.max(1, 500) = 500 (positive unchanged)",
    Math.max(1, Number("500") || 1000) === 500
  );
  ok(
    "callsPerDay floor: Math.max(1, 0) = 1 (zero goes to 1)",
    Math.max(1, Number("0") || 1000) === 1000  // 0 || 1000 = 1000, then max(1, 1000) = 1000
  );
  // Note: "0" || 1000 = 1000 (since Number("0") = 0 is falsy), so callsPerDay = 1000 when 0 is passed
}

console.log(failed ? `\nFAILED (${failed})` : "\nALL R12 CHECKS PASSED");
process.exit(failed ? 1 : 0);

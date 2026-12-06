// R12 (autonomous): two correctness fixes
// (1) claude-sonnet-5 price updated to $3/$15 after introductory period expired 2026-08-31
// (2) detectVendorFromModel now recognises o4-series and Gemini models
import { analyze } from "../src/core/analyze.ts";
import { priceFor } from "../src/core/pricing.ts";

let failed = 0;
const ok = (n, c, x = "") => { console.log(`${c ? "✓" : "✗"} ${n}${x ? "  " + x : ""}`); if (!c) failed++; };

// --- (1) claude-sonnet-5 price: $3 input / $15 output (not introductory $2/$10) ---
{
  const { price, matched } = priceFor("claude-sonnet-5");
  ok("claude-sonnet-5 is in the price table", matched);
  ok("claude-sonnet-5 input price is $3/1M (not introductory $2)", Math.abs(price.input - 3) < 1e-9, `got $${price.input}`);
  ok("claude-sonnet-5 output price is $15/1M (not introductory $10)", Math.abs(price.output - 15) < 1e-9, `got $${price.output}`);
  ok("claude-sonnet-5 cachedInput is $0.30/1M", Math.abs(price.cachedInput - 0.3) < 1e-9, `got $${price.cachedInput}`);
}

// Cost sanity: a usage-only sonnet-5 call now bills at $3/$15, not $2/$10.
// messages:[] so callInputTokens falls back to usage.inputTokens (the common case
// for Anthropic API export logs that carry usage but no raw request body).
{
  const r = analyze([{
    model: "claude-sonnet-5",
    messages: [],
    usage: { input_tokens: 10000, output_tokens: 1000 },
  }]);
  // Expected: (10000 * 3 + 1000 * 15) / 1_000_000 = 0.03 + 0.015 = 0.045
  const expected = (10000 * 3 + 1000 * 15) / 1_000_000;
  ok(
    "claude-sonnet-5 trace totalUSD uses $3/$15 rates",
    Math.abs(r.totalUSD - expected) < 1e-9,
    `got $${r.totalUSD.toFixed(6)}, expected $${expected.toFixed(6)}`
  );
}

// --- (2a) o4-mini is now detected as openai (not unknown) ---
{
  const r = analyze([{
    model: "o4-mini",
    messages: [{ role: "user", content: "What is 2+2?" }, { role: "assistant", content: "4" }],
    usage: { prompt_tokens: 20, completion_tokens: 3 },
  }]);
  ok("o4-mini vendor detected as openai", r.vendor === "openai", `got '${r.vendor}'`);
}

// --- (2b) gemini-2.5-pro is now detected as google (not unknown) ---
{
  const r = analyze([{
    model: "gemini-2.5-pro",
    messages: [{ role: "user", content: "Summarise this paragraph briefly." }, { role: "assistant", content: "It says X." }],
    usage: { prompt_tokens: 30, completion_tokens: 5 },
  }]);
  ok("gemini-2.5-pro vendor detected as google", r.vendor === "google", `got '${r.vendor}'`);
}

// --- (2c) unusedCache gives Gemini-specific fix advice for a google-vendor trace ---
{
  const bigSys = "You are a classifier.\n" +
    Array.from({ length: 150 }, (_, i) => `Rule ${i}: label ${i % 5} when pattern ${i}.`).join("\n");
  const r = analyze([
    { model: "gemini-2.5-pro", messages: [{ role: "system", content: bigSys }, { role: "user", content: "first query" }] },
    { model: "gemini-2.5-pro", messages: [{ role: "system", content: bigSys }, { role: "user", content: "second query" }] },
    { model: "gemini-2.5-pro", messages: [{ role: "system", content: bigSys }, { role: "user", content: "third query" }] },
  ]);
  const f = r.findings.find((f) => f.detector === "unused-cache");
  ok("unused-cache fires on a repeated Gemini prefix", !!f);
  ok(
    "unused-cache fix advice mentions CachedContent (Gemini API, not OpenAI auto-cache)",
    !!f && f.fix.includes("CachedContent"),
    f ? f.fix.slice(0, 80) : "(no finding)"
  );
  ok(
    "unused-cache fix advice does NOT say 'OpenAI auto-caches' for a Gemini trace",
    !!f && !f.fix.includes("OpenAI auto-caches"),
    f ? f.fix.slice(0, 80) : "(no finding)"
  );
}

console.log(failed ? `\nFAILED (${failed})` : "\nALL R12 CHECKS PASSED");
process.exit(failed ? 1 : 0);

// R12 (autonomous): CI gate must fail safe on CLI flag edge cases.
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const run = (...a) => spawnSync(join(root, "node_modules/.bin/tsx"), [join(root, "src/cli.ts"), ...a], { encoding: "utf8" });
let failed = 0;
const ok = (n, c, x = "") => { console.log(`${c ? "✓" : "✗"} ${n}${x ? "  " + x : ""}`); if (!c) failed++; };

const base = ["--ci", "--example", "agent", "--max-waste", "1"];
ok("--ci over budget fails (baseline)", run(...base).status === 1);
const j = run(...base, "--json");
ok("--ci --json still fails the gate (was fail-open)", j.status === 1, `exit=${j.status}`);
let parsed; try { parsed = JSON.parse(j.stdout); } catch {}
ok("--ci --json emits {report, ci}", !!parsed?.report && parsed?.ci?.pass === false);
ok("trailing --fail-on (no value) hard-errors", run("--ci", "--example", "agent", "--max-waste", "99", "--fail-on").status === 2);
ok("--format with bogus value hard-errors", run(...base, "--format", "bogus").status === 2);
ok("--format with missing value hard-errors", run("--ci", "--example", "agent", "--format").status === 2);
ok("--max-waste missing value hard-errors", run("--ci", "--example", "agent", "--max-waste").status === 2);
process.exit(failed ? 1 : 0);

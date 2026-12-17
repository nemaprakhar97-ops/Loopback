import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("./canonical.ts", import.meta.url), "utf8");
const js = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
}).outputText;
const { canonicalRedirect, CANONICAL_HOST } = await import(
  `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`
);

test("the canonical host is loopbackjobs.com", () => {
  assert.equal(CANONICAL_HOST, "loopbackjobs.com");
});

test("the old workers.dev address redirects to the same page on loopbackjobs.com", () => {
  const res = canonicalRedirect(
    new Request("https://loopback.nemaprakhar97.workers.dev/managers?write=1"),
  );
  assert.equal(res.status, 301);
  assert.equal(res.headers.get("Location"), "https://loopbackjobs.com/managers?write=1");
});

test("www redirects to the bare domain", () => {
  const res = canonicalRedirect(new Request("https://www.loopbackjobs.com/privacy"));
  assert.equal(res.status, 301);
  assert.equal(res.headers.get("Location"), "https://loopbackjobs.com/privacy");
});

test("a POST to the old address keeps its method with a 308", () => {
  const res = canonicalRedirect(
    new Request("https://loopback.nemaprakhar97.workers.dev/api/imports", { method: "POST" }),
  );
  assert.equal(res.status, 308);
  assert.equal(res.headers.get("Location"), "https://loopbackjobs.com/api/imports");
});

test("loopbackjobs.com and local development are served directly", () => {
  for (const url of [
    "https://loopbackjobs.com/",
    "http://localhost:5173/",
    "http://127.0.0.1:8787/",
    "https://loopback.example.test/",
  ])
    assert.equal(canonicalRedirect(new Request(url)), null, url);
});

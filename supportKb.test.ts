import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { publicKbBody } from "./supportKb";

test("an internal- slug is never public, whatever its body says", () => {
  assert.equal(publicKbBody({ slug: "internal-example", body: "Looks harmless" }), null);
  assert.equal(publicKbBody({ slug: "Internal-x", body: "[public-help]\nHello" }), null);
});

test("the [internal] section and the [public-help] marker are removed", () => {
  const body = "[public-help]\r\nYour pass lasts a year.\r\n\r\n[Internal] drafting rules: say sorry\r\nmore rules";
  assert.equal(publicKbBody({ slug: "game-x", body }), "Your pass lasts a year.");
});

test("an article that is only AI text has nothing public", () => {
  assert.equal(publicKbBody({ slug: "x", body: "[internal]\nsecret" }), null);
  assert.equal(publicKbBody({ slug: "x", body: null }), null);
});

test("an ordinary article is unchanged, including the word internal inside a sentence", () => {
  const body = "Where is my order?\n\nOur internal [internal] mention mid-line stays.";
  assert.equal(publicKbBody({ slug: "where-is-my-order", body }), body);
});

test("a [public-help] marker on the same line as the text is removed too", () => {
  assert.equal(publicKbBody({ slug: "game-language", body: "[public-help] English only." }), "English only.");
  assert.equal(publicKbBody({ slug: "x", body: "[public-help]" }), null);
});

test("the reader uses the public view, never the table that also holds private notes", () => {
  const src = readFileSync("supportKb.ts", "utf8");
  assert.equal(src.match(/\.from\("support_kb_public"\)/g)?.length, 3);
  assert.ok(!src.includes('.from("support_kb_articles")'));
  assert.ok(!src.includes("internal_notes"));
});

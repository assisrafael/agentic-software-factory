import assert from "node:assert/strict";
import test from "node:test";
import * as core from "../src/index.ts";

test("core entry point loads", () => {
  assert.equal(typeof core, "object");
});

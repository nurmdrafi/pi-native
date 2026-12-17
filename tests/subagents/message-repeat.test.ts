import assert from "node:assert/strict";
import { test } from "node:test";
import { MessageRepeatGuard } from "../../extensions/subagents/message-repeat.ts";

test("suppresses an identical pending or acknowledged follow-up in one parent", () => {
  const guard = new MessageRepeatGuard();
  const finish = guard.begin("parent", "child", "do work", 0);
  assert.ok(finish);
  assert.equal(guard.begin("parent", " child ", " do work ", 1), undefined);
  finish(true);
  assert.equal(guard.begin("parent", "child", "do work", 2), undefined);
  assert.ok(guard.begin("parent", "child", "do different work", 3));
  assert.ok(guard.begin("other", "child", "do work", 3));
  assert.ok(guard.begin("parent", "child", "do work", 300_000));
});

test("failed delivery and a new user-input epoch leave an exact retry available", () => {
  const guard = new MessageRepeatGuard();
  guard.begin("parent", "child", "do work", 0)?.(false);
  const stale = guard.begin("parent", "child", "do work", 1);
  assert.ok(stale);
  guard.clear("parent");
  stale(true);
  assert.ok(guard.begin("parent", "child", "do work", 2));
});

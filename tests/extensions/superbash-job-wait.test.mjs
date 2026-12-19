import assert from "node:assert/strict";
import test from "node:test";
import { waitForJob } from "../../extensions/superbash/job-wait.ts";

test("timed-out and aborted polls detach while the job remains running", async () => {
  const job = { state: "running", waiters: new Set() };
  const polls = Array.from({ length: 40 }, () => waitForJob(job, 5));
  assert.equal(job.waiters.size, 40);
  await Promise.all(polls);
  assert.equal(job.waiters.size, 0);
  const controller = new AbortController();
  const poll = waitForJob(job, 30_000, controller.signal);
  controller.abort();
  await assert.rejects(poll, /Command aborted/);
  assert.equal(job.waiters.size, 0);
});

test("completion wakes all current polls", async () => {
  const job = { state: "running", waiters: new Set() };
  const polls = [waitForJob(job, 30_000), waitForJob(job, 30_000)];
  job.state = "finished";
  for (const notify of job.waiters) notify();
  await Promise.all(polls);
  assert.equal(job.waiters.size, 0);
  await waitForJob(job, 30_000);
  assert.equal(job.waiters.size, 0);
});

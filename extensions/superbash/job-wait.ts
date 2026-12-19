type WaitableJob = {
  state: "running" | "finished" | "cancelled" | "failed";
  waiters: Set<() => void>;
};

/** Timed polls detach on timeout or abort, even while the job remains running. */
export async function waitForJob(job: WaitableJob, wait: number, signal?: AbortSignal): Promise<void> {
  if (job.state !== "running" || wait === 0) return;
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (aborted = false) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      job.waiters.delete(completed);
      signal?.removeEventListener("abort", abort);
      if (aborted) reject(new Error("Command aborted"));
      else resolve();
    };
    const abort = () => finish(true);
    const completed = () => finish();
    const timer = setTimeout(() => finish(), wait);
    job.waiters.add(completed);
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) abort();
  });
}

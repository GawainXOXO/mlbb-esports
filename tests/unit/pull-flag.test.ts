import { describe, expect, it } from "vitest";
import { manualPullEnabled, minIntervalMs } from "../../lib/ingest/pull";

describe("tarik data Rone manual", () => {
  it("hanya mengikuti RONE_MANUAL_PULL, juga di produksi", () => {
    expect(manualPullEnabled({ RONE_MANUAL_PULL: "on", NODE_ENV: "production" })).toBe(true);
    expect(manualPullEnabled({ RONE_MANUAL_PULL: "on", NODE_ENV: "development" })).toBe(true);
    expect(manualPullEnabled({ NODE_ENV: "production" })).toBe(false);
    expect(manualPullEnabled({ RONE_MANUAL_PULL: "yes", NODE_ENV: "production" })).toBe(false);
  });

  it("jeda antarpermintaan tidak bisa di bawah 2 detik", () => {
    expect(minIntervalMs({ RONE_MIN_INTERVAL_MS: "500", NODE_ENV: "test" })).toBe(2000);
    expect(minIntervalMs({ RONE_MIN_INTERVAL_MS: "5000", NODE_ENV: "test" })).toBe(5000);
  });
});

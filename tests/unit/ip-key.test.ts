import { describe, expect, it } from "vitest";
import { ipKey } from "../../backend/auth/service";

describe("ipKey", () => {
  it("IPv4 apa adanya", () => {
    expect(ipKey("203.0.113.7")).toBe("203.0.113.7");
    expect(ipKey("::ffff:203.0.113.7")).toBe("203.0.113.7");
  });
  it("IPv6 dipotong ke blok /64", () => {
    expect(ipKey("2001:db8:1:2::1")).toBe("2001:db8:1:2::/64");
    expect(ipKey("2001:0DB8:0001:0002:aaaa:bbbb:cccc:dddd")).toBe("2001:db8:1:2::/64");
    expect(ipKey("2001:db8::5")).toBe("2001:db8:0:0::/64");
  });
});

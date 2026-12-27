import { describe, expect, it } from "vitest";
import { authErrorMessage, toAuthErrorCode } from "./auth-errors";

describe("toAuthErrorCode", () => {
  it("recognizes the allow-list message, which has no useful code", () => {
    expect(
      toAuthErrorCode({
        code: "unknown",
        message: "This email is not on the allow list.",
      }),
    ).toBe("not_allowed");
  });

  it("maps codes, and falls back to a general failure", () => {
    expect(toAuthErrorCode({ code: "otp_expired" })).toBe("link_expired");
    expect(toAuthErrorCode({ code: "something_new" })).toBe("failed");
    expect(toAuthErrorCode({})).toBe("failed");
  });
});

describe("authErrorMessage", () => {
  it("never shows text taken from the URL", () => {
    expect(authErrorMessage("<b>hello</b>")).toBe(authErrorMessage("failed"));
    expect(authErrorMessage("toString")).toBe(authErrorMessage("failed"));
  });
});

import { expect, it, vi } from "vitest";
import { authMessage } from "../src/lib/cloud";

it.each([
  [{ status: 401, message: "Invalid API key" }, "publishable key"],
  [{ status: 500, code: "unexpected_failure", message: "Error sending confirmation email" }, "Confirm email"],
  [{ status: 404, message: "requested path is invalid" }, "Project URL"],
  [{ status: 500, code: "strange" }, "(strange)"],
  [{ name: "AuthRetryableFetchError", status: 0 }, "Check your connection"],
])("explains %o", (error, text) => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(authMessage(error)).toContain(text);
});

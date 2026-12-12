import { beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";

const { captured, db } = vi.hoisted(() => ({
  captured: { config: null as any },
  db: {
    user: { findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    employee: { findFirst: vi.fn() },
    passwordResetToken: { findFirst: vi.fn(), deleteMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock("next-auth", () => ({
  default: (config: any) => {
    captured.config = config;
    return { handlers: {}, auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() };
  },
  CredentialsSignin: class extends Error {
    code = "credentials";
  },
}));
vi.mock("@/lib/prisma", () => ({ prisma: db }));

import "@/lib/auth";
import { POST as resetPassword } from "@/app/api/auth/reset-password/route";
import { resetRateLimitStores } from "@/lib/rate-limit";
import nextConfig from "../../next.config.mjs";

const authorize = (email: string, password: string) =>
  captured.config.providers
    .find((p: any) => p.id === "credentials")
    .options.authorize({ email, password });

const searchedPhone = () => db.user.findFirst.mock.calls[0][0].where.OR[1].phone;

beforeEach(() => {
  vi.clearAllMocks();
  resetRateLimitStores();
});

describe("Login regressions", () => {
  it("looks up an email containing a phone number as an email", async () => {
    db.user.findFirst.mockResolvedValue({
      id: "u1",
      email: "raj9876543210@gmail.com",
      emailVerified: new Date(),
      password: await bcrypt.hash("correct-password", 4),
      role: "USER",
    });

    const user = await authorize("raj9876543210@gmail.com", "correct-password");

    expect(user.id).toBe("u1");
    expect(db.user.findFirst.mock.calls[0][0].where.OR[0].email.equals).toBe("raj9876543210@gmail.com");
  });

  it("still normalizes a bare mobile number", async () => {
    db.user.findFirst.mockResolvedValue(null);
    db.employee.findFirst.mockResolvedValue(null);

    await expect(authorize("98765 43210", "x")).rejects.toMatchObject({ code: "invalid_credentials" });
    expect(searchedPhone()).toBe("+919876543210");
  });

  it("marks an unverified email as verified when its reset code is used", async () => {
    const { createHash } = await import("crypto");
    db.passwordResetToken.findFirst.mockResolvedValue({
      otp: createHash("sha256").update("123456").digest("hex"),
      expires: new Date(Date.now() + 60_000),
    });

    const res = await resetPassword(
      new Request("http://localhost/api/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ email: "a@example.com", otp: "123456", newPassword: "new-password-1" }),
      })
    );

    expect(res.status).toBe(200);
    expect(db.user.updateMany).toHaveBeenCalledWith({
      where: { email: "a@example.com", emailVerified: null },
      data: { emailVerified: expect.any(Date) },
    });
  });

  it("redirects www pages, but not /api, to the host Google returns to", async () => {
    const [rule] = await (nextConfig as any).redirects();

    expect(rule.has).toEqual([{ type: "host", value: "www.tailoringturba.com" }]);
    expect(rule.destination).toBe("https://tailoringturba.com/:path");
    expect(rule.source).toContain("(?!api/");
  });
});

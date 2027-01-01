import { afterEach, expect, it, vi } from "vitest";
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});
async function setup() {
  vi.stubEnv("VITE_AUTH_PROVIDER", "clerk");
  vi.resetModules();
  const a = await import("../src/services/clerkAuth.js");
  const signIn: any = {
    status: "needs_client_trust",
    password: vi.fn().mockResolvedValue({ error: null }),
    finalize: vi.fn().mockResolvedValue({ error: null }),
    mfa: {
      sendEmailCode: vi.fn().mockResolvedValue({ error: null }),
      verifyEmailCode: vi.fn().mockImplementation(async () => {
        signIn.status = "complete";
        return { error: null };
      }),
    },
    sso: vi.fn().mockResolvedValue({ error: null }),
    create: vi.fn().mockResolvedValue({ error: null }),
    resetPasswordEmailCode: {
      sendCode: vi.fn().mockResolvedValue({ error: null }),
      verifyCode: vi.fn().mockImplementation(async () => {
        signIn.status = "needs_new_password";
        return { error: null };
      }),
      submitPassword: vi.fn().mockImplementation(async () => {
        signIn.status = "complete";
        return { error: null };
      }),
    },
  };
  const signUp: any = {
    status: "missing_requirements",
    password: vi.fn().mockResolvedValue({ error: null }),
    finalize: vi.fn().mockResolvedValue({ error: null }),
    verifications: {
      sendEmailCode: vi.fn().mockResolvedValue({ error: null }),
      verifyEmailCode: vi.fn().mockImplementation(async () => {
        signUp.status = "complete";
        return { error: null };
      }),
    },
  };
  a.installClerkRuntime({
    clerk: { loaded: true, user: null, session: null },
    signIn,
    signUp,
  } as never);
  return { a, signIn, signUp };
}
it("Clerk sign-in preserves provider challenge rather than fabricating a session", async () => {
  const { a, signIn } = await setup();
  const result = await a.clerkSignIn(
    "controlled@example.invalid",
    "controlled-not-a-real-password",
  );
  expect(result.data.session).toBeNull();
  expect(a.clerkCodeRequired()).toBe(true);
  expect(signIn.mfa.sendEmailCode).toHaveBeenCalledTimes(1);
  await a.verifyClerkCode("000000");
  expect(signIn.mfa.verifyEmailCode).toHaveBeenCalledWith({ code: "000000" });
  expect(signIn.finalize).toHaveBeenCalledTimes(1);
});
it("Clerk signup requests provider verification and retains required legal metadata", async () => {
  const { a, signUp } = await setup();
  await a.clerkSignUp({
    email: "controlled@example.invalid",
    password: "controlled-not-a-real-password",
    firstName: "Controlled",
    lastName: "",
  });
  expect(signUp.password).toHaveBeenCalledWith(
    expect.objectContaining({ legalAccepted: true }),
  );
  expect(signUp.verifications.sendEmailCode).toHaveBeenCalledTimes(1);
  await a.verifyClerkCode("000000");
  expect(signUp.verifications.verifyEmailCode).toHaveBeenCalledWith({
    code: "000000",
  });
  expect(signUp.finalize).toHaveBeenCalledTimes(1);
});
it("Clerk reset requires the existing reset attempt and verifies code before submitting password", async () => {
  const { a, signIn } = await setup();
  await expect(
    a.clerkUpdatePassword("controlled-not-a-real-password", "000000"),
  ).rejects.toThrow("Request a password reset");
  await a.clerkReset("controlled@example.invalid");
  await a.clerkUpdatePassword("controlled-not-a-real-password", "000000");
  expect(signIn.resetPasswordEmailCode.sendCode).toHaveBeenCalledTimes(1);
  expect(signIn.resetPasswordEmailCode.verifyCode).toHaveBeenCalledWith({
    code: "000000",
  });
  expect(signIn.resetPasswordEmailCode.submitPassword).toHaveBeenCalledTimes(1);
});
it("Clerk OAuth keeps unsafe return URL on the application origin", async () => {
  const { a, signIn } = await setup();
  vi.stubGlobal("window", {
    location: {
      origin: "https://careerradar.test.invalid",
      search: "?redirect=https%3A%2F%2Foutside.invalid",
    },
  });
  await a.clerkGoogle();
  expect(signIn.sso).toHaveBeenCalledWith({
    strategy: "oauth_google",
    redirectUrl: "https://careerradar.test.invalid/onboarding",
    redirectCallbackUrl:
      "https://careerradar.test.invalid/auth/callback?redirect=%2Fonboarding",
  });
});

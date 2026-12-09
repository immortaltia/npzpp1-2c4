import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";
import { prisma } from "../src/db";
import { api, bearer, createUser } from "./helpers";

describe("POST /api/auth/register", () => {
  it("creates a user, returns a token and never exposes the password", async () => {
    const res = await api()
      .post("/api/auth/register")
      .send({ email: "new@example.com", password: "password123", name: "New User" });

    expect(res.status).toBe(201);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toEqual({
      id: expect.any(String),
      email: "new@example.com",
      name: "New User",
    });
    expect(JSON.stringify(res.body)).not.toContain("password123");
    expect(res.body.user.password).toBeUndefined();
  });

  it("stores only a hash of the password", async () => {
    await api()
      .post("/api/auth/register")
      .send({ email: "hash@example.com", password: "password123", name: "Hash" });

    const stored = await prisma.user.findUnique({ where: { email: "hash@example.com" } });
    expect(stored).not.toBeNull();
    expect(stored!.password).not.toBe("password123");
    expect(stored!.password.startsWith("$2")).toBe(true);
  });

  it("normalizes email by trimming and lowercasing", async () => {
    const res = await api()
      .post("/api/auth/register")
      .send({ email: "  MiXeD@Example.COM  ", password: "password123", name: "Mixed" });

    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe("mixed@example.com");
  });

  it("rejects a duplicate email regardless of letter case", async () => {
    await createUser({ email: "taken@example.com" });

    const res = await api()
      .post("/api/auth/register")
      .send({ email: "TAKEN@example.com", password: "password123", name: "Other" });

    expect(res.status).toBe(409);
  });

  it("rejects passwords shorter than 8 characters", async () => {
    const res = await api()
      .post("/api/auth/register")
      .send({ email: "short@example.com", password: "1234567", name: "Short" });

    expect(res.status).toBe(400);
    expect(await prisma.user.count()).toBe(0);
  });

  it("rejects invalid email and missing name", async () => {
    const badEmail = await api()
      .post("/api/auth/register")
      .send({ email: "not-an-email", password: "password123", name: "X" });
    const noName = await api()
      .post("/api/auth/register")
      .send({ email: "a@example.com", password: "password123" });

    expect(badEmail.status).toBe(400);
    expect(noName.status).toBe(400);
  });
});

describe("POST /api/auth/login", () => {
  it("returns a token that grants access to /me", async () => {
    const { user, password } = await createUser({ email: "login@example.com" });

    const login = await api()
      .post("/api/auth/login")
      .send({ email: "LOGIN@example.com", password });

    expect(login.status).toBe(200);
    expect(login.body.user.id).toBe(user.id);

    const me = await api().get("/api/auth/me").set(...bearer(login.body.token));
    expect(me.status).toBe(200);
    expect(me.body).toEqual({ id: user.id, email: user.email, name: user.name });
  });

  it("gives the same 401 answer for a wrong password and an unknown email", async () => {
    const { user } = await createUser();

    const wrongPassword = await api()
      .post("/api/auth/login")
      .send({ email: user.email, password: "wrong-password" });
    const unknownEmail = await api()
      .post("/api/auth/login")
      .send({ email: "nobody@example.com", password: "password123" });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
  });

  it("rejects a malformed body", async () => {
    const res = await api().post("/api/auth/login").send({ email: "x" });
    expect(res.status).toBe(400);
  });
});

describe("authentication middleware", () => {
  it("rejects requests without a token", async () => {
    const res = await api().get("/api/auth/me");
    expect(res.status).toBe(401);
  });

  it("rejects a malformed Authorization header", async () => {
    const res = await api().get("/api/auth/me").set("Authorization", "Token abc");
    expect(res.status).toBe(401);
  });

  it("rejects a token signed with another secret", async () => {
    const forged = jwt.sign({ userId: "x", email: "x@example.com" }, "another-secret");
    const res = await api().get("/api/auth/me").set(...bearer(forged));
    expect(res.status).toBe(401);
  });

  it("rejects an expired token", async () => {
    const { user } = await createUser();
    const expired = jwt.sign(
      { userId: user.id, email: user.email },
      process.env.JWT_SECRET!,
      { expiresIn: -10 }
    );
    const res = await api().get("/api/auth/me").set(...bearer(expired));
    expect(res.status).toBe(401);
  });

  it("returns 404 for a valid token of a deleted user", async () => {
    const { user, token } = await createUser();
    await prisma.user.delete({ where: { id: user.id } });

    const res = await api().get("/api/auth/me").set(...bearer(token));
    expect(res.status).toBe(404);
  });
});

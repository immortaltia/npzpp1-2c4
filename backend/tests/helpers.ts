import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import request from "supertest";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { buildSearchText } from "../src/utils/searchText";

export const app = createApp();

export const api = () => request(app);

export async function resetDb() {
  await prisma.review.deleteMany();
  await prisma.rsvp.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
}

let counter = 0;

export async function createUser(overrides: { email?: string; name?: string; password?: string } = {}) {
  counter += 1;
  const password = overrides.password ?? "password123";
  const user = await prisma.user.create({
    data: {
      email: overrides.email ?? `user${counter}@example.com`,
      name: overrides.name ?? `User ${counter}`,
      password: await bcrypt.hash(password, 4),
    },
  });
  const token = jwt.sign({ userId: user.id, email: user.email }, process.env.JWT_SECRET!, {
    expiresIn: "1h",
  });
  return { user, token, password };
}

export function bearer(token: string): [string, string] {
  return ["Authorization", `Bearer ${token}`];
}

export function futureDate(days = 7) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

export function pastDate(days = 7) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

export async function createEvent(
  organizerId: string,
  overrides: Partial<{
    title: string;
    description: string;
    startDate: Date;
    location: string;
    isOnline: boolean;
    onlineUrl: string | null;
    category: string;
    tags: string;
    searchText: string;
  }> = {}
) {
  const data = {
    title: "Sample event",
    description: "Sample description",
    startDate: futureDate(),
    location: "Kyiv",
    isOnline: false,
    category: "Tech",
    tags: "",
    organizerId,
    ...overrides,
  };
  return prisma.event.create({ data: { searchText: buildSearchText(data), ...data } });
}

export async function createRsvp(userId: string, eventId: string, status: "GOING" | "INTERESTED" | "NOT_GOING") {
  return prisma.rsvp.create({ data: { userId, eventId, status } });
}

export function validEventBody(overrides: Record<string, unknown> = {}) {
  return {
    title: "Meetup",
    description: "Monthly meetup",
    startDate: futureDate().toISOString(),
    location: "Lviv",
    isOnline: false,
    category: "Tech",
    tags: ["node", "express"],
    ...overrides,
  };
}

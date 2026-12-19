import { describe, expect, it } from "vitest";
import {
  formatDay,
  formatLongDate,
  formatMonth,
  formatShortDate,
  formatTime,
} from "../utils/date";
import { isHttpUrl } from "../utils/url";

describe("date formatting", () => {
  const date = new Date(2027, 0, 10, 15, 30);

  it("formats the day with two digits and the month in short form", () => {
    expect(formatDay(new Date(2027, 0, 5))).toBe("05");
    expect(formatMonth(date)).toBe("Jan");
  });

  it("uses a 24-hour clock including midnight", () => {
    expect(formatTime(date)).toBe("15:30");
    expect(formatTime(new Date(2027, 0, 10, 0, 5))).toBe("00:05");
    expect(formatTime(new Date(2027, 0, 10, 9, 0))).toBe("09:00");
  });

  it("puts the day before the month", () => {
    expect(formatShortDate(date)).toBe("10 Jan 2027");
    expect(formatLongDate(date)).toMatch(/^Sunday,? 10 January 2027$/);
  });
});

describe("isHttpUrl", () => {
  it("accepts http and https links, ignoring surrounding spaces", () => {
    expect(isHttpUrl("https://meet.example.com/room")).toBe(true);
    expect(isHttpUrl("http://example.com")).toBe(true);
    expect(isHttpUrl("  https://example.com  ")).toBe(true);
  });

  it("rejects other schemes and malformed values", () => {
    expect(isHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isHttpUrl("data:text/html,<b>x</b>")).toBe(false);
    expect(isHttpUrl("ftp://example.com")).toBe(false);
    expect(isHttpUrl("example.com")).toBe(false);
    expect(isHttpUrl("")).toBe(false);
  });
});

import { z } from "zod";

export function validDate(message: string) {
  return z.string().refine((value) => !Number.isNaN(new Date(value).getTime()), message);
}

export const httpUrl = z
  .string()
  .trim()
  .url("Must be a valid URL")
  .refine((value) => {
    try {
      const protocol = new URL(value).protocol;
      return protocol === "http:" || protocol === "https:";
    } catch {
      return false;
    }
  }, "URL must start with http:// or https://");

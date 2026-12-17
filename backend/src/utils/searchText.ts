import { prisma } from "../db";

interface Searchable {
  title: string;
  description: string;
  tags: string;
}

function fold(value: string): string {
  return value.normalize("NFC").toLowerCase();
}

export function normalizeSearchTerm(value: string): string {
  return fold(value.trim());
}

export function buildSearchText(event: Searchable): string {
  return fold([event.title, event.description, event.tags].join("\n"));
}

export function omitSearchText<T extends { searchText?: string }>(
  event: T
): Omit<T, "searchText"> {
  const { searchText: _omit, ...rest } = event;
  return rest;
}

export async function backfillSearchText(batchSize = 200): Promise<number> {
  let updated = 0;
  for (;;) {
    const batch = await prisma.event.findMany({
      where: { searchText: "" },
      select: { id: true, title: true, description: true, tags: true },
      take: batchSize,
    });
    if (batch.length === 0) {
      return updated;
    }
    await prisma.$transaction(
      batch.map((event) =>
        prisma.event.update({
          where: { id: event.id },
          data: { searchText: buildSearchText(event) },
        })
      )
    );
    updated += batch.length;
  }
}

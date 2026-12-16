import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Clock, IdGenerator, Note } from "../src/core/types.ts";

const TEMP_ROOT = fileURLToPath(new URL("./.tmp/", import.meta.url));

export async function createTempDir(prefix: string): Promise<string> {
  await mkdir(TEMP_ROOT, { recursive: true });
  return mkdtemp(join(TEMP_ROOT, `${prefix}-`));
}

export async function removeTempDir(dirPath: string): Promise<void> {
  await rm(dirPath, { recursive: true, force: true });
}

export async function withTempDir<T>(
  prefix: string,
  action: (dir: string) => Promise<T>,
): Promise<T> {
  const dir = await createTempDir(prefix);
  try {
    return await action(dir);
  } finally {
    await removeTempDir(dir);
  }
}

export interface MutableClock extends Clock {
  set(value: string): void;
}

export function createMutableClock(start: string): MutableClock {
  let current = start;
  return {
    now: () => current,
    set: (value: string) => {
      current = value;
    },
  };
}

export function createSequentialIds(prefix = "note"): IdGenerator {
  let counter = 0;
  return {
    next: () => {
      counter += 1;
      return `${prefix}_${counter}`;
    },
  };
}

export function makeNote(overrides: Partial<Note> = {}): Note {
  return {
    id: "note_1",
    title: "Sample note",
    content: "Sample content",
    tags: ["dev"],
    createdAt: "2026-12-16T00:00:00.000Z",
    updatedAt: "2026-12-16T00:00:00.000Z",
    ...overrides,
  };
}

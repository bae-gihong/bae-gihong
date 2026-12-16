export interface Note {
  id: string;
  title: string;
  content: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface NoteDraft {
  title: string;
  content?: string;
  tags?: string[];
}

export interface NotePatch {
  title?: string;
  content?: string;
  tags?: string[];
}

export type NoteSortField = "createdAt" | "updatedAt" | "title";

export type SortOrder = "asc" | "desc";

export interface NoteQuery {
  text?: string;
  tag?: string;
  limit?: number;
  offset?: number;
  sort?: NoteSortField;
  order?: SortOrder;
}

export interface NotePage {
  items: Note[];
  total: number;
  limit: number;
  offset: number;
}

export interface Clock {
  now(): string;
}

export interface IdGenerator {
  next(): string;
}

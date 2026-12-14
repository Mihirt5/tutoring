import type { Problem } from "@/lib/types";
import catalog from "./public.json";
export const PROBLEMS = catalog as Problem[];
export const problemById = new Map(PROBLEMS.map(p => [p.id, p]));
export const ALL_TAGS = [...new Set(PROBLEMS.flatMap(p => p.tags))].sort();
export const ALL_SOURCES = [...new Set(PROBLEMS.map(p => p.source))].sort();

import { z } from "zod";

export const documentId = z.string().min(1).max(100).describe("Document id from list_documents");
export const trackId = z.number().int().describe("Track id from get_document");
export const clipId = z.string().min(1).max(100).describe("Clip id from get_document");
export const confirm = z.boolean().default(false).describe("Must be true. Ask the user first");
export const overwrite = z.boolean().default(false).describe("Replace the file if it exists");
export const seconds = z.number().min(0).max(360_000);
export const markerName = z.string().min(1).max(200);
/** The rates Audition offers. */
export const sampleRate = z.number().int().min(8000).max(192_000);

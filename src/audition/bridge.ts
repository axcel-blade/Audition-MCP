import { existsSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { ToolError } from "../utils/errors.js";
import type { AuditionAdapter, DocumentDetails, DocumentSummary, Operation, Operations } from "./types.js";

const RETRY_MS = 100;

/** Runs operations one at a time, and waits where Audition finishes work after a script has ended. */
export class AuditionBridge {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly adapter: AuditionAdapter,
    private readonly timeoutMs: number,
  ) {}

  get source(): AuditionAdapter["source"] {
    return this.adapter.source;
  }

  /** Runs a whole tool without another tool's steps in between. */
  exclusive<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(work);
    this.queue = result.catch(() => undefined);
    return result;
  }

  /** RETRY means nothing was done yet: the document was busy, or Audition had to switch to it first. */
  async run<O extends Operation>(op: O, args: Operations[O]["args"]): Promise<Operations[O]["result"]> {
    const deadline = Date.now() + this.timeoutMs;
    for (;;) {
      try {
        return await this.adapter.run(op, args, Math.max(1000, deadline - Date.now()));
      } catch (err) {
        if (!(err instanceof ToolError) || err.code !== "RETRY") throw err;
        if (Date.now() > deadline) throw new ToolError("BRIDGE_TIMEOUT", `${err.message} Waited ${this.timeoutMs / 1000} s; nothing was changed.`);
        await sleep(RETRY_MS);
      }
    }
  }

  /** Waits until a document's current work, such as an effect, is done. */
  settled(id: string): Promise<DocumentDetails> {
    return this.poll(
      () => this.run("describe", { id }),
      (doc) => !doc.busy,
      "Audition is still working on the document. Check it with get_document.",
    );
  }

  /** Waits for a document that was not open before, such as a mixdown. */
  async newDocument(before: DocumentSummary[]): Promise<DocumentDetails> {
    const known = new Set(before.map((d) => d.id));
    const created = await this.poll(
      async () => (await this.run("list", {})).find((d) => !known.has(d.id)),
      (doc) => doc !== undefined,
      "Audition is still creating the new file. Look for it with list_documents.",
    );
    return this.settled(created!.id);
  }

  /** Waits until Audition has written a file and finished with the document. */
  async written(path: string, id: string): Promise<DocumentDetails> {
    const doc = await this.settled(id);
    await this.poll(
      () => Promise.resolve(existsSync(path)),
      (exists) => exists,
      `Audition has not written ${path} yet. It may still do so.`,
    );
    return doc;
  }

  private async poll<T>(read: () => Promise<T>, done: (value: T) => boolean, late: string): Promise<T> {
    const deadline = Date.now() + this.timeoutMs;
    for (;;) {
      const value = await read();
      if (done(value)) return value;
      if (Date.now() > deadline) throw new ToolError("OUTCOME_UNKNOWN", late);
      await sleep(RETRY_MS);
    }
  }
}

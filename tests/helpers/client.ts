import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { loadConfig } from "../../src/config/index.js";
import { createServer } from "../../src/server.js";

/** A client connected to a server in the same process. */
export async function connect(env: Record<string, string> = {}): Promise<Client> {
  const server = createServer(loadConfig({ AUDITION_ADAPTER: "mock", ...env }));
  const client = new Client({ name: "test", version: "0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

export interface Body {
  ok: boolean;
  source?: string;
  data?: any;
  error?: { code: string; message: string };
}

export async function call(client: Client, name: string, args: Record<string, unknown> = {}): Promise<Body> {
  const result = await client.callTool({ name, arguments: args });
  return JSON.parse((result.content as { text: string }[])[0]!.text) as Body;
}

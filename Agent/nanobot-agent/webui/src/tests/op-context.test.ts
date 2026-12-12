import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearHostedConfig, setHostedConfig } from "@/hosted";
import { NanobotClient } from "@/lib/nanobot-client";

class FakeSocket {
  static instances: FakeSocket[] = [];
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  readyState = FakeSocket.CONNECTING;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;

  constructor(_url: string) {
    FakeSocket.instances.push(this);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = FakeSocket.CLOSED;
    this.onclose?.();
  }
  fakeOpen() {
    this.readyState = FakeSocket.OPEN;
    this.onopen?.();
  }
}

function lastSocket(): FakeSocket {
  const s = FakeSocket.instances.at(-1);
  if (!s) throw new Error("no socket");
  return s;
}

function sentFrames(): Record<string, unknown>[] {
  return lastSocket().sent.map((raw) => JSON.parse(raw));
}

beforeEach(() => {
  FakeSocket.instances = [];
  clearHostedConfig();
  vi.useFakeTimers();
});

afterEach(() => {
  clearHostedConfig();
  vi.useRealTimers();
});

function makeClient(): NanobotClient {
  const client = new NanobotClient({
    url: "ws://test",
    reconnect: false,
    socketFactory: (url) => new FakeSocket(url) as unknown as WebSocket,
  });
  client.connect();
  lastSocket().fakeOpen();
  client.attach("chat-1");
  lastSocket().sent = [];
  return client;
}

describe("operation context frame", () => {
  it("does not add op_context when hosted page context is not enabled", () => {
    setHostedConfig({
      credential: "c",
      pageContext: { module: "leads", path: "/leads/1" },
    });
    const client = makeClient();
    client.sendMessage("chat-1", "hello", undefined, { turnId: "t1" });
    const msg = sentFrames().find((f) => f.type === "message");
    expect(msg).toBeDefined();
    expect(msg?.op_context).toBeUndefined();
  });

  it("adds op_context from hosted page context when enabled", () => {
    setHostedConfig({
      credential: "c",
      collectPageContext: true,
      pageContext: {
        module: "leads",
        path: "/leads/123",
        selected: { entity_type: "lead", id: "abc" },
      },
    });
    const client = makeClient();
    client.sendMessage("chat-1", "this lead", undefined, { turnId: "t2" });
    const msg = sentFrames().find((f) => f.type === "message");
    expect(msg?.op_context).toEqual({
      module: "leads",
      path: "/leads/123",
      selected: { entity_type: "lead", id: "abc" },
    });
  });

  it("prefers an explicit opContext over hosted page context", () => {
    setHostedConfig({
      credential: "c",
      collectPageContext: true,
      pageContext: { module: "leads" },
    });
    const client = makeClient();
    client.sendMessage("chat-1", "hello", undefined, {
      turnId: "t3",
      opContext: { module: "contacts" },
    });
    const msg = sentFrames().find((f) => f.type === "message");
    expect(msg?.op_context).toEqual({ module: "contacts" });
  });
});

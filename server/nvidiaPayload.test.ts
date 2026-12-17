import { describe, expect, it } from "vitest";
import { buildNvidiaChatPayload, resolveNvidiaModel } from "../supabase/functions/nvidia-proxy/payload";

describe("NVIDIA NIM chat payload", () => {
  it("uses a non-empty default model when the secret is empty or whitespace", () => {
    expect(resolveNvidiaModel("   ")).toBe("nvidia/nemotron-3.5-lightning-30b-a3b");
    expect(resolveNvidiaModel(undefined)).toBe("nvidia/nemotron-3.5-lightning-30b-a3b");
  });

  it("always includes model, messages and non-streaming completion options", () => {
    const payload = buildNvidiaChatPayload({
      model: "  nvidia/nemotron-3.5-lightning-30b-a3b  ",
      systemPrompt: "system",
      question: "question",
      maxTokens: 420,
    });

    expect(payload).toEqual({
      model: "nvidia/nemotron-3.5-lightning-30b-a3b",
      messages: [
        { role: "system", content: "system" },
        { role: "user", content: "question" },
      ],
      temperature: 0.1,
      max_tokens: 420,
      stream: false,
    });
  });
});

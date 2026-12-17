export type NvidiaChatMessage = {
  role: "system" | "user";
  content: string;
};

export type NvidiaChatPayload = {
  model: string;
  messages: NvidiaChatMessage[];
  temperature: number;
  max_tokens: number;
  stream: false;
};

export function resolveNvidiaModel(value: string | undefined | null) {
  return value?.trim() || "nvidia/nemotron-3.5-lightning-30b-a3b";
}

export function buildNvidiaChatPayload({
  model,
  systemPrompt,
  question,
  maxTokens,
}: {
  model: string;
  systemPrompt: string;
  question: string;
  maxTokens: number;
}): NvidiaChatPayload {
  const resolvedModel = resolveNvidiaModel(model);
  return {
    model: resolvedModel,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: question },
    ],
    temperature: 0.1,
    max_tokens: maxTokens,
    stream: false,
  };
}

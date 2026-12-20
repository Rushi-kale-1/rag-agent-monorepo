export const DEFAULT_RAG_CONFIG = {
  chunkingStrategy: "fixed",
  searchMode: "vector",
  topK: 5,
};

export const CHUNKING_STRATEGIES = {
  fixed: "Fixed size (800 characters, 100 overlap)",
  sentence: "Sentence-based",
  paragraph: "Paragraph-based",
};

export function validateRagConfig(config) {
  if (!config || !Object.hasOwn(CHUNKING_STRATEGIES, config.chunkingStrategy)) return "Select a valid chunking strategy.";
  if (!["vector", "hybrid"].includes(config.searchMode)) return "Select a valid search mode.";
  if (!Number.isInteger(config.topK) || config.topK < 1 || config.topK > 100) return "Top K must be a whole number between 1 and 100.";
  return "";
}

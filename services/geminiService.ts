export {
  buildExistingJobsContext,
  FALLBACK_GEMINI_MODEL,
  getGeminiApiKey,
  hasGeminiApiKey,
  mapParsedDraftToJobPreview,
  parseJobLocallyFallback,
  parseJobWithGemini,
  PRIMARY_GEMINI_MODEL,
} from './gemini';
export type {
  ExistingJobSummary,
  GeminiParseOptions,
  GeminiParseResponse,
  MultimodalImageInput,
  ParsedJobDraft,
} from './gemini';

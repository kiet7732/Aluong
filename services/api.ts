import { Job, ParsedJobPreview } from '../types/job';
import { getTodayIso } from '../utils/formatters';
import {
  hasGeminiApiKey,
  mapParsedDraftToJobPreview,
  MultimodalImageInput,
  ParsedJobDraft,
  parseJobLocallyFallback,
  parseJobWithGemini,
} from './gemini';

const GEMINI_TEXT_TIMEOUT_MS = 10_000;
const GEMINI_IMAGE_TIMEOUT_MS = 16_000;

export class ApiError extends Error {
  public readonly status: number;
  public readonly details?: string;

  constructor(message: string, status: number, details?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

export interface SmartParseOptions {
  currentDate?: string;
  existingJobs?: Job[];
  image?: MultimodalImageInput | null;
  preferredRole?: string | null;
}

export interface SmartParseResult {
  preview: ParsedJobPreview;
  draft: ParsedJobDraft;
  source: 'gemini' | 'offline';
  modelUsed?: string;
  notice?: string;
}

/**
 * Direct client-side Gemini 3.5 Flash-Lite parser (with 3.1 Flash-Lite fallback)
 * supporting Context-Aware Job Linking and multimodal recruitment images.
 * Automatically falls back to the local deterministic parser when offline.
 */
export async function parseJobSmart(
  input: string,
  optionsOrDate: string | SmartParseOptions = {}
): Promise<SmartParseResult> {
  const opts: SmartParseOptions =
    typeof optionsOrDate === 'string'
      ? { currentDate: optionsOrDate }
      : optionsOrDate;

  const trimmed = input.trim();
  const hasImage = Boolean(opts.image?.base64);

  if (!trimmed && !hasImage) {
    throw new ApiError('Vui lòng nhập mô tả công việc hoặc đính kèm ảnh tuyển dụng.', 400);
  }

  const currentDate = opts.currentDate || getTodayIso();
  const existingJobs = opts.existingJobs || [];

  // Skip network call cleanly if EXPO_PUBLIC_GEMINI_API_KEY is missing/empty
  if (!hasGeminiApiKey()) {
    const draft = parseJobLocallyFallback(trimmed, currentDate, existingJobs);
    return {
      preview: mapParsedDraftToJobPreview(draft, currentDate),
      draft,
      source: 'offline',
      notice:
        'Chưa cấu hình API Key Gemini — đang dùng chế độ bóc tách ngoại tuyến',
    };
  }

  const controller = new AbortController();
  const timeoutMs = hasImage ? GEMINI_IMAGE_TIMEOUT_MS : GEMINI_TEXT_TIMEOUT_MS;
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await parseJobWithGemini(trimmed, {
      currentDate,
      existingJobs,
      image: opts.image,
      preferredRole: opts.preferredRole,
      signal: controller.signal,
    });
    const preview = mapParsedDraftToJobPreview(res.draft, currentDate);
    return {
      preview,
      draft: res.draft,
      source: 'gemini',
      modelUsed: res.modelUsed,
    };
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : '';
    const isTimeout =
      error instanceof Error && error.name === 'AbortError';
    const isRateLimit = errMsg.includes('429');
    const isBadJson =
      error instanceof SyntaxError || errMsg.toLowerCase().includes('json');

    let notice =
      hasImage && !trimmed
        ? 'Không thể kết nối AI để đọc ảnh — ảnh đã được giữ lại, vui lòng điền nhanh thông tin bên dưới.'
        : 'Không thể kết nối Gemini AI — đã tự động bóc tách bằng chế độ ngoại tuyến';
    if (isTimeout) {
      notice =
        hasImage && !trimmed
          ? 'AI đọc ảnh quá thời gian — ảnh đã được giữ lại, vui lòng thử lại hoặc tự điền bên dưới.'
          : 'Kết nối AI quá thời gian — đã tự động bóc tách bằng chế độ ngoại tuyến';
    } else if (isRateLimit) {
      notice =
        hasImage && !trimmed
          ? 'Gemini AI đang quá tải (429) nên chưa đọc được ảnh — vui lòng thử lại sau ít phút hoặc tự điền.'
          : 'Gemini AI đang quá tải (429) — đã chuyển sang chế độ bóc tách ngoại tuyến';
    } else if (isBadJson) {
      notice =
        hasImage && !trimmed
          ? 'Phản hồi AI không hợp lệ khi đọc ảnh — ảnh đã được giữ lại để bạn tự kiểm tra.'
          : 'Phản hồi AI không hợp lệ — đã tự động bóc tách bằng chế độ ngoại tuyến';
    }

    const draft = parseJobLocallyFallback(trimmed, currentDate, existingJobs);
    return {
      preview: mapParsedDraftToJobPreview(draft, currentDate),
      draft,
      source: 'offline',
      notice,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Backwards-compatible facade returning `ParsedJobPreview` directly.
 */
export async function parseJobNaturalLanguage(
  input: string,
  currentDate: string = getTodayIso()
): Promise<ParsedJobPreview> {
  const result = await parseJobSmart(input, { currentDate });
  return result.preview;
}

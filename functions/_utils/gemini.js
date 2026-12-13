const GEMINI_TIMEOUT_MS = 8000;
const MAX_ATTEMPTS = 3;
const MAX_RETRY_DELAY_MS = 1800;

export class GeminiCallError extends Error {
  constructor(message, { code, status, upstreamMessage = "", durationMs = 0, requestTime } = {}) {
    super(message);
    this.name = "GeminiCallError";
    this.code = code;
    this.status = status;
    this.upstreamMessage = upstreamMessage;
    this.durationMs = durationMs;
    this.requestTime = requestTime;
  }
}

function retryDelay(response, attempt) {
  const retryAfter = response.headers.get("retry-after");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    const dateDelay = Date.parse(retryAfter) - Date.now();
    const delay = Number.isFinite(seconds) ? seconds * 1000 : dateDelay;
    if (Number.isFinite(delay) && delay > 0) {
      return Math.min(delay, MAX_RETRY_DELAY_MS);
    }
  }
  return Math.min(400 * (2 ** attempt), MAX_RETRY_DELAY_MS);
}

function safeUpstreamMessage(bodyText) {
  try {
    const body = JSON.parse(bodyText);
    const message = body?.error?.message;
    return typeof message === "string" ? message.replace(/\s+/g, " ").slice(0, 240) : "";
  } catch {
    return "";
  }
}

export async function callGemini({ apiKey, model, body }) {
  const startedAt = Date.now();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    let response;
    let responseText;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
      });
      responseText = await response.text();
    } catch (error) {
      const timedOut = error?.name === "TimeoutError" || error?.name === "AbortError";
      throw new GeminiCallError(
        timedOut ? "Gemini 응답 시간이 초과되었습니다." : "Gemini 서버에 연결할 수 없습니다.",
        {
          code: timedOut ? "GEMINI_TIMEOUT" : "GEMINI_CONNECTION_ERROR",
          status: timedOut ? 504 : 502,
          upstreamMessage: timedOut ? "요청 시간이 초과되었습니다." : "Gemini 네트워크 요청에 실패했습니다.",
          durationMs: Date.now() - startedAt,
          requestTime: new Date(startedAt).toISOString(),
        },
      );
    }

    if (response.ok) {
      try {
        return {
          data: JSON.parse(responseText),
          durationMs: Date.now() - startedAt,
          attempts: attempt + 1,
          requestTime: new Date(startedAt).toISOString(),
        };
      } catch {
        throw new GeminiCallError("Gemini 응답을 JSON으로 읽을 수 없습니다.", {
          code: "GEMINI_RESPONSE_FORMAT",
          status: 502,
          upstreamMessage: "성공 응답이 JSON 형식이 아닙니다.",
          durationMs: Date.now() - startedAt,
          requestTime: new Date(startedAt).toISOString(),
        });
      }
    }

    const upstreamMessage = safeUpstreamMessage(responseText);
    const retryable = response.status === 429 || response.status === 503 || response.status === 500;
    if (retryable && attempt < MAX_ATTEMPTS - 1) {
      await new Promise(resolve => setTimeout(resolve, retryDelay(response, attempt)));
      continue;
    }

    const code = response.status === 429
      ? "GEMINI_RATE_LIMIT"
      : response.status === 503 || response.status === 500
        ? "GEMINI_OVERLOADED"
        : response.status === 400
          ? "GEMINI_BAD_REQUEST"
          : response.status === 401 || response.status === 403
            ? "GEMINI_AUTH_ERROR"
            : response.status === 404
              ? "GEMINI_MODEL_ERROR"
              : "GEMINI_UPSTREAM_ERROR";
    throw new GeminiCallError("Gemini 요청이 실패했습니다.", {
      code,
      status: response.status,
      upstreamMessage,
      durationMs: Date.now() - startedAt,
      requestTime: new Date(startedAt).toISOString(),
    });
  }

  throw new GeminiCallError("Gemini 요청이 실패했습니다.", {
    code: "GEMINI_UPSTREAM_ERROR",
    status: 502,
    durationMs: Date.now() - startedAt,
    requestTime: new Date(startedAt).toISOString(),
  });
}

export function reportGeminiFailure(model, error, { apiKey, image } = {}) {
  let errorMessage = error?.upstreamMessage || error?.message || "Unknown Gemini error";
  if (apiKey) errorMessage = errorMessage.split(apiKey).join("[REDACTED]");
  if (image) errorMessage = errorMessage.split(image).join("[IMAGE_DATA_REDACTED]");
  console.error(JSON.stringify({
    timestamp: error?.requestTime || new Date().toISOString(),
    model,
    httpStatus: Number.isInteger(error?.status) ? error.status : null,
    durationMs: Number.isFinite(error?.durationMs) ? error.durationMs : 0,
    errorCode: error?.code || "GEMINI_UNKNOWN_ERROR",
    errorMessage: errorMessage.slice(0, 240),
  }));
}

export function publicGeminiError(error) {
  if (error?.code === "GEMINI_TIMEOUT") {
    return { status: 504, code: error.code, message: "Gemini 응답 시간이 초과되었습니다. 잠시 후 다시 제출해 주세요." };
  }
  if (error?.code === "GEMINI_CONNECTION_ERROR") {
    return { status: 502, code: error.code, message: "Gemini 서비스에 연결할 수 없습니다. 네트워크 상태를 확인한 뒤 다시 제출해 주세요." };
  }
  if (error?.code === "GEMINI_RATE_LIMIT") {
    return { status: 429, code: error.code, message: "Gemini 요청 한도를 초과했습니다. 잠시 후 다시 제출해 주세요." };
  }
  if (error?.code === "GEMINI_OVERLOADED") {
    return { status: 503, code: error.code, message: "Gemini 서비스가 일시적으로 과부하 상태입니다. 잠시 후 다시 제출해 주세요." };
  }
  if (error?.code === "GEMINI_BAD_REQUEST") {
    return { status: 400, code: error.code, message: "사진 데이터 또는 AI 요청 형식이 올바르지 않습니다. 다시 촬영해 주세요." };
  }
  if (error?.code === "GEMINI_AUTH_ERROR") {
    return { status: 503, code: error.code, message: "Gemini API 키 설정을 확인해 주세요." };
  }
  if (error?.code === "GEMINI_MODEL_ERROR") {
    return { status: 503, code: error.code, message: "설정한 Gemini 모델을 사용할 수 없습니다. GEMINI_MODEL 설정을 확인해 주세요." };
  }
  if (error?.code === "GEMINI_RESPONSE_FORMAT") {
    return { status: 502, code: error.code, message: "AI 응답 형식이 올바르지 않습니다. 잠시 후 다시 제출해 주세요." };
  }
  return { status: 502, code: error?.code || "GEMINI_UPSTREAM_ERROR", message: "AI 판정 서비스에서 오류가 발생했습니다. 잠시 후 다시 제출해 주세요." };
}

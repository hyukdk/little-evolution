import { callGemini, publicGeminiError, reportGeminiFailure } from "../_utils/gemini.js";
import { getDailyObjectForDate, getSeoulDate, isValidIsoDate } from "../_utils/missions.js";

const MAX_IMAGE_BASE64_LENGTH = 7_000_000;

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

export async function onRequestPost({ request, env }) {
  if (
    !env.MISSION_KV ||
    typeof env.MISSION_KV.get !== "function" ||
    typeof env.MISSION_KV.put !== "function"
  ) {
    return jsonResponse({
      success: false,
      code: "MISSION_KV_UNAVAILABLE",
      error: "미션 중복 확인 서버가 설정되지 않았습니다. 보상은 지급되지 않습니다.",
    }, 503);
  }

  if (!env.GEMINI_API_KEY) {
    const error = { code: "GEMINI_API_KEY_MISSING", status: 503, durationMs: 0, message: "GEMINI_API_KEY is not configured." };
    reportGeminiFailure(env.GEMINI_MODEL || "gemini-2.0-flash", error);
    return jsonResponse({
      success: false,
      code: error.code,
      error: "Gemini API 키가 설정되지 않았습니다. Cloudflare 설정을 확인해 주세요.",
    }, 503);
  }

  let input;
  try {
    input = await request.json();
  } catch {
    return jsonResponse({ success: false, code: "REQUEST_INVALID", error: "요청 형식이 올바르지 않습니다." }, 400);
  }

  const { image, mimeType, targetObject, missionDate } = input || {};
  if (
    typeof image !== "string" ||
    image.length === 0 ||
    image.length > MAX_IMAGE_BASE64_LENGTH ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(image) ||
    !["image/jpeg", "image/png", "image/webp"].includes(mimeType) ||
    typeof targetObject !== "string" ||
    targetObject.length < 1 ||
    targetObject.length > 40
  ) {
    return jsonResponse({ success: false, code: "IMAGE_DATA_INVALID", error: "사진 또는 미션 데이터가 올바르지 않습니다." }, 400);
  }

  if (!isValidIsoDate(missionDate)) {
    return jsonResponse({ success: false, code: "MISSION_DATE_INVALID", error: "미션 날짜 형식이 올바르지 않습니다." }, 400);
  }
  if (missionDate !== getSeoulDate()) {
    return jsonResponse({ success: false, code: "MISSION_DATE_NOT_TODAY", error: "미션 날짜가 한국 시간 기준 오늘이 아닙니다." }, 400);
  }
  if (targetObject !== getDailyObjectForDate(missionDate)) {
    return jsonResponse({ success: false, code: "MISSION_TARGET_MISMATCH", error: "오늘의 목표 사물과 요청한 사물이 일치하지 않습니다." }, 400);
  }

  const model = env.GEMINI_MODEL || "gemini-2.0-flash";
  let upstream;
  try {
    upstream = await callGemini({
      apiKey: env.GEMINI_API_KEY,
      model,
      body: {
        contents: [{
          parts: [
            {
              text: `실제 사진 속 사물을 판정하세요. 목표 사물은 "${targetObject}"입니다. 텍스트만 보이는 경우, 그림이나 화면 속 사물인 경우, 흐릿하거나 대상을 식별할 수 없는 경우 accepted=false로 판단하세요. 사진에 사물이 여러 개 있어도 목표 사물이 명확하면 accepted=true입니다. 실제 물리적 사물과 의미적으로 일치해야 합니다. 정답을 추측하지 말고 한국어 reason을 JSON으로만 반환하세요.`,
            },
            { inlineData: { mimeType, data: image } },
          ],
        }],
        generationConfig: {
          responseMimeType: "application/json",
          maxOutputTokens: 160,
          responseSchema: {
            type: "OBJECT",
            properties: {
              accepted: { type: "BOOLEAN" },
              detectedObject: { type: "STRING" },
              confidence: { type: "NUMBER" },
              reason: { type: "STRING" },
            },
            required: ["accepted", "detectedObject", "confidence", "reason"],
          },
          temperature: 0,
        },
      },
    });
  } catch (error) {
    reportGeminiFailure(model, error, { apiKey: env.GEMINI_API_KEY, image });
    const publicError = publicGeminiError(error);
    return jsonResponse({ success: false, code: publicError.code, error: publicError.message }, publicError.status);
  }

  let result;
  try {
    const candidate = upstream.data.candidates?.[0];
    if (!candidate?.content?.parts?.length) {
      throw new Error("Gemini 응답에 candidates[0].content.parts가 없습니다.");
    }
    const text = candidate.content.parts
      .map(part => typeof part.text === "string" ? part.text : "")
      .join("");
    if (!text.trim()) {
      throw new Error("Gemini 응답에 텍스트가 없습니다.");
    }
    result = JSON.parse(text);
  } catch {
    const error = {
      code: "GEMINI_RESPONSE_FORMAT",
      status: 502,
      durationMs: upstream.durationMs,
      requestTime: upstream.requestTime,
      message: "Gemini response is missing valid candidate text or JSON.",
    };
    reportGeminiFailure(model, error, { apiKey: env.GEMINI_API_KEY, image });
    return jsonResponse({ success: false, code: "GEMINI_RESPONSE_FORMAT", error: "AI 판정 결과를 읽을 수 없습니다." }, 502);
  }

  if (
    typeof result.accepted !== "boolean" ||
    typeof result.detectedObject !== "string" ||
    typeof result.confidence !== "number" ||
    !Number.isFinite(result.confidence) ||
    typeof result.reason !== "string"
  ) {
    reportGeminiFailure(model, {
      code: "GEMINI_RESPONSE_SCHEMA",
      status: 502,
      durationMs: upstream.durationMs,
      requestTime: upstream.requestTime,
      message: "Gemini response did not match the required object schema.",
    }, { apiKey: env.GEMINI_API_KEY, image });
    return jsonResponse({ success: false, code: "GEMINI_RESPONSE_SCHEMA", error: "AI 판정 결과 형식이 올바르지 않습니다." }, 502);
  }

  const verified = result.accepted && result.confidence >= 0.75;
  if (verified) {
    const ip = request.headers.get("cf-connecting-ip") || "unknown";
    const key = `object:${missionDate}:${targetObject}:${ip}`;
    try {
      const completed = await env.MISSION_KV.get(key);
      if (completed) {
        return jsonResponse({
          success: true,
          verified: false,
          duplicate: true,
          detectedObject: result.detectedObject.slice(0, 40),
          confidence: Math.max(0, Math.min(1, result.confidence)),
          reason: "오늘의 사물 미션 보상은 이미 지급되었습니다.",
        });
      }
      await env.MISSION_KV.put(key, "completed", { expirationTtl: 172800 });
    } catch {
      console.error(JSON.stringify({
        timestamp: upstream.requestTime,
        model,
        httpStatus: null,
        durationMs: upstream.durationMs,
        errorCode: "MISSION_KV_ERROR",
        errorMessage: "MISSION_KV read or write failed.",
      }));
      return jsonResponse({ success: false, code: "MISSION_KV_ERROR", error: "미션 중복 확인 서버 오류입니다. 보상은 지급되지 않았습니다." }, 503);
    }
  }
  return jsonResponse({
    success: true,
    verified,
    detectedObject: result.detectedObject.slice(0, 40),
    confidence: Math.max(0, Math.min(1, result.confidence)),
    reason: result.reason.slice(0, 160),
  });
}

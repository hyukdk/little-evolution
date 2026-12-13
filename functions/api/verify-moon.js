import { callGemini, publicGeminiError, reportGeminiFailure } from "../_utils/gemini.js";
import { getSeoulDate, isValidIsoDate } from "../_utils/missions.js";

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

  const { image, mimeType, missionDate } = input || {};
  if (
    typeof image !== "string" ||
    image.length === 0 ||
    image.length > MAX_IMAGE_BASE64_LENGTH ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(image) ||
    !["image/jpeg", "image/png", "image/webp"].includes(mimeType)
  ) {
    return jsonResponse({ success: false, code: "IMAGE_DATA_INVALID", error: "사진 또는 촬영 날짜가 올바르지 않습니다." }, 400);
  }

  if (!isValidIsoDate(missionDate)) {
    return jsonResponse({ success: false, code: "MISSION_DATE_INVALID", error: "미션 날짜 형식이 올바르지 않습니다." }, 400);
  }
  if (missionDate !== getSeoulDate()) {
    return jsonResponse({ success: false, code: "MISSION_DATE_NOT_TODAY", error: "미션 날짜가 한국 시간 기준 오늘이 아닙니다." }, 400);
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
              text: "사진에 실제 달이 촬영되었는지 시각적으로 판정하세요. 둥근 조명이나 다른 물체, 그림·화면 속 달은 실제 달로 인정하지 마세요. 실제 달이 식별되면 달 원반 안에서 밝게 보이는 부분의 비율과 원반 형태를 바탕으로 보름달 시각 유사도 fullnessPercent를 0부터 100 사이로 평가하세요. 사진 전체의 노출 밝기가 아니라 달 원반의 밝은 면 비율을 판단해야 합니다. 구름이나 건물에 가려 달의 형태를 신뢰성 있게 판정하기 어렵다면 confidence를 낮추세요. confidence는 실제 달 식별의 확실성(0~1)이고 fullnessPercent는 보름달에 가까운 정도(0~100)입니다. 한국어 reason을 포함한 JSON만 반환하세요.",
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
              moonDetected: { type: "BOOLEAN" },
              fullnessPercent: { type: "NUMBER" },
              confidence: { type: "NUMBER" },
              reason: { type: "STRING" },
            },
            required: ["moonDetected", "fullnessPercent", "confidence", "reason"],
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
    typeof result.moonDetected !== "boolean" ||
    typeof result.fullnessPercent !== "number" ||
    !Number.isFinite(result.fullnessPercent) ||
    result.fullnessPercent < 0 ||
    result.fullnessPercent > 100 ||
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

  const verified = result.moonDetected && result.fullnessPercent >= 90;
  let reason = result.reason.slice(0, 160);
  if (!result.moonDetected) {
    reason = "사진에서 실제 달을 확인하지 못했습니다.";
  } else if (result.fullnessPercent < 90) {
    reason = `달의 보름달 시각 유사도는 ${Math.round(result.fullnessPercent)}%로, 인증 기준 90%에 미치지 않습니다.`;
  }

  if (verified) {
    const ip = request.headers.get("cf-connecting-ip") || "unknown";
    const key = `moon:${missionDate}:${ip}`;
    try {
      const completed = await env.MISSION_KV.get(key);
      if (completed) {
        return jsonResponse({
          success: true,
          verified: false,
          duplicate: true,
          moonDetected: result.moonDetected,
          fullnessPercent: Math.max(0, Math.min(100, result.fullnessPercent)),
          confidence: Math.max(0, Math.min(1, result.confidence)),
          reason: "오늘의 보름달 미션 보상은 이미 지급되었습니다.",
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
    moonDetected: result.moonDetected,
    fullnessPercent: Math.max(0, Math.min(100, result.fullnessPercent)),
    confidence: Math.max(0, Math.min(1, result.confidence)),
    reason,
  });
}

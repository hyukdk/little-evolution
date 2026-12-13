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
  if (!env.GEMINI_API_KEY) {
    return jsonResponse({ success: false, error: "AI 판정 서버가 아직 설정되지 않았습니다." }, 503);
  }

  let input;
  try {
    input = await request.json();
  } catch {
    return jsonResponse({ success: false, error: "요청 형식이 올바르지 않습니다." }, 400);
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
    targetObject.length > 40 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(missionDate || "")
  ) {
    return jsonResponse({ success: false, error: "사진 또는 미션 데이터가 올바르지 않습니다." }, 400);
  }

  const model = env.GEMINI_MODEL || "gemini-2.0-flash";
  let upstream;
  try {
    upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": env.GEMINI_API_KEY,
        },
        body: JSON.stringify({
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
        }),
        signal: AbortSignal.timeout(12_000),
      },
    );
  } catch {
    return jsonResponse({ success: false, error: "AI 서버 연결 또는 분석 시간이 초과되었습니다." }, 504);
  }

  if (!upstream.ok) {
    return jsonResponse({ success: false, error: `AI 판정 서비스 오류 (HTTP ${upstream.status})` }, 502);
  }

  let result;
  try {
    const response = await upstream.json();
    const candidate = response.candidates?.[0];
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
    return jsonResponse({ success: false, error: "AI 판정 결과를 읽을 수 없습니다." }, 502);
  }

  if (
    typeof result.accepted !== "boolean" ||
    typeof result.detectedObject !== "string" ||
    typeof result.confidence !== "number" ||
    !Number.isFinite(result.confidence) ||
    typeof result.reason !== "string"
  ) {
    return jsonResponse({ success: false, error: "AI 판정 결과 형식이 올바르지 않습니다." }, 502);
  }

  const verified = result.accepted && result.confidence >= 0.75;
  if (verified && env.MISSION_KV) {
    const ip = request.headers.get("cf-connecting-ip") || "unknown";
    const key = `object:${missionDate}:${targetObject}:${ip}`;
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
  }
  return jsonResponse({
    success: true,
    verified,
    detectedObject: result.detectedObject.slice(0, 40),
    confidence: Math.max(0, Math.min(1, result.confidence)),
    reason: result.reason.slice(0, 160),
  });
}

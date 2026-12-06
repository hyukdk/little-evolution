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
    return jsonResponse({ error: "AI 판정 서버가 아직 설정되지 않았습니다." }, 503);
  }

  let input;
  try {
    input = await request.json();
  } catch {
    return jsonResponse({ error: "요청 형식이 올바르지 않습니다." }, 400);
  }

  const { activity, mimeType, image } = input || {};
  if (
    !["moon", "object"].includes(activity) ||
    !["image/jpeg", "image/png", "image/webp"].includes(mimeType) ||
    typeof image !== "string" ||
    image.length === 0 ||
    image.length > MAX_IMAGE_BASE64_LENGTH ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(image)
  ) {
    return jsonResponse({ error: "사진 데이터가 올바르지 않습니다." }, 400);
  }

  const task = activity === "moon"
    ? "사진에 밤하늘의 실제 보름달이 보이면 accepted=true로 판단하세요. 달이 없거나 초승달/반달이거나, 화면·그림·인쇄물 속 달이면 false입니다."
    : "사진에 실제 프라이팬이 보이면 accepted=true로 판단하세요. 프라이팬이 없거나 화면·그림·인쇄물 속 프라이팬이면 false입니다.";

  let upstream;
  try {
    upstream = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": env.GEMINI_API_KEY,
        },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: `사진에서 대상 여부를 판정하세요. ${task} 짧은 한국어 사유를 작성하고 JSON만 반환하세요.` },
              { inline_data: { mime_type: mimeType, data: image } },
            ],
          }],
          generationConfig: {
            responseMimeType: "application/json",
            maxOutputTokens: 128,
            responseSchema: {
              type: "OBJECT",
              properties: {
                accepted: { type: "BOOLEAN" },
                confidence: { type: "NUMBER" },
                reason: { type: "STRING" },
              },
              required: ["accepted", "confidence", "reason"],
            },
            temperature: 0,
          },
        }),
        signal: AbortSignal.timeout(10_000),
      },
    );
  } catch {
    return jsonResponse({ error: "AI 판정 요청이 시간 초과되었거나 연결에 실패했습니다." }, 504);
  }

  if (!upstream.ok) {
    return jsonResponse({ error: `AI 판정 서비스 오류 (HTTP ${upstream.status})` }, 502);
  }

  let result;
  try {
    const response = await upstream.json();
    const text = response.candidates?.[0]?.content?.parts
      ?.map(part => part.text || "")
      .join("");
    result = JSON.parse(text);
  } catch {
    return jsonResponse({ error: "AI 판정 결과를 읽을 수 없습니다." }, 502);
  }

  if (
    typeof result.accepted !== "boolean" ||
    typeof result.confidence !== "number" ||
    typeof result.reason !== "string"
  ) {
    return jsonResponse({ error: "AI 판정 결과 형식이 올바르지 않습니다." }, 502);
  }

  const accepted = result.accepted && result.confidence >= 0.7;
  return jsonResponse({
    accepted,
    confidence: Math.max(0, Math.min(1, result.confidence)),
    reason: result.reason.slice(0, 120),
  });
}

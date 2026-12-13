const MAX_IMAGE_BASE64_LENGTH = 7_000_000;
const SYNODIC_MONTH_DAYS = 29.53058867;
const KNOWN_NEW_MOON_UTC = Date.UTC(2000, 0, 6, 18, 14);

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

function lunarInfo(dateText) {
  const date = new Date(`${dateText}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  const age = ((date.getTime() - KNOWN_NEW_MOON_UTC) / 86400000) % SYNODIC_MONTH_DAYS;
  const normalizedAge = age < 0 ? age + SYNODIC_MONTH_DAYS : age;
  const phaseFraction = normalizedAge / SYNODIC_MONTH_DAYS;
  const distanceToFull = Math.abs(phaseFraction - 0.5);
  const fullMoonWindow = distanceToFull <= 0.065;
  return {
    normalizedAge: Number(normalizedAge.toFixed(2)),
    phaseFraction: Number(phaseFraction.toFixed(4)),
    moonPhase: fullMoonWindow ? "full_moon" : phaseFraction < 0.5 ? "waxing" : "waning",
    fullMoonWindow,
  };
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

  const { image, mimeType, missionDate } = input || {};
  if (
    typeof image !== "string" ||
    image.length === 0 ||
    image.length > MAX_IMAGE_BASE64_LENGTH ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(image) ||
    !["image/jpeg", "image/png", "image/webp"].includes(mimeType) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(missionDate || "")
  ) {
    return jsonResponse({ success: false, error: "사진 또는 촬영 날짜가 올바르지 않습니다." }, 400);
  }

  const astronomy = lunarInfo(missionDate);
  if (!astronomy) {
    return jsonResponse({ success: false, error: "촬영 날짜를 확인할 수 없습니다." }, 400);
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
                text: "실제 밤하늘 사진 속 달을 판정하세요. 둥근 흰 물체만으로 성공 처리하지 마세요. 실제 달이 식별되고 구름 또는 건물에 심하게 가려지지 않았으며 둥근 보름달 형태에 가까울 때 moonDetected=true와 fullMoonCandidate=true로 판단하세요. 화면·사진·그림 속 달은 false입니다. 한국어 reason과 JSON만 반환하세요.",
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
                fullMoonCandidate: { type: "BOOLEAN" },
                confidence: { type: "NUMBER" },
                reason: { type: "STRING" },
              },
              required: ["moonDetected", "fullMoonCandidate", "confidence", "reason"],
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
    typeof result.moonDetected !== "boolean" ||
    typeof result.fullMoonCandidate !== "boolean" ||
    typeof result.confidence !== "number" ||
    !Number.isFinite(result.confidence) ||
    typeof result.reason !== "string"
  ) {
    return jsonResponse({ success: false, error: "AI 판정 결과 형식이 올바르지 않습니다." }, 502);
  }

  const verified = astronomy.fullMoonWindow &&
    result.moonDetected &&
    result.fullMoonCandidate &&
    result.confidence >= 0.75;
  let reason = result.reason.slice(0, 160);
  if (!astronomy.fullMoonWindow) {
    reason = "촬영한 날은 천문학적 보름달 조건에 해당하지 않습니다.";
  } else if (!result.moonDetected) {
    reason = "사진에서 실제 달을 확인하지 못했습니다.";
  } else if (!result.fullMoonCandidate) {
    reason = "달은 보이지만 보름달 형태에 충분히 가깝지 않습니다.";
  }

  if (verified && env.MISSION_KV) {
    const ip = request.headers.get("cf-connecting-ip") || "unknown";
    const key = `moon:${missionDate}:${ip}`;
    const completed = await env.MISSION_KV.get(key);
    if (completed) {
      return jsonResponse({
        success: true,
        verified: false,
        duplicate: true,
        moonDetected: result.moonDetected,
        fullMoonCandidate: result.fullMoonCandidate,
        moonPhase: astronomy.moonPhase,
        confidence: Math.max(0, Math.min(1, result.confidence)),
        reason: "오늘의 보름달 미션 보상은 이미 지급되었습니다.",
      });
    }
    await env.MISSION_KV.put(key, "completed", { expirationTtl: 172800 });
  }

  return jsonResponse({
    success: true,
    verified,
    moonDetected: result.moonDetected,
    fullMoonCandidate: result.fullMoonCandidate,
    moonPhase: astronomy.moonPhase,
    confidence: Math.max(0, Math.min(1, result.confidence)),
    reason,
  });
}

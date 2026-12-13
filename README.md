# 삐이 키우기 v1.0 · pet-rpg-v9

## 변경 사항
- 시작 화면을 첨부한 Start 이미지로 교체하고, 홈 잔디 배경·움직이는 삐이·대화 풍선과 에너지 광고 보상 안내 추가
- 모바일 활동 사진의 얼굴/달 구도와 달 밝기를 보정하고, 대화별 능력치 보상·10회 진행률 및 광고 에너지 잔여 횟수 표시 추가
- 파란색 화면 배경에 체크무늬를 적용하고, 사다리 화면에 흐린 배경 이미지 추가
- 미니게임 시작/결과와 배틀 탭에 투명 배경의 빨간 머리띠 삐이를 적용하고 퍼즐 출구 표시를 정렬
- 활동 탭을 능력치별 참여 횟수로 표시하고 걷기 사진을 선글라스 착용 러너로 교체
- 걷기 사진 출처: [Quino Al / Unsplash](https://unsplash.com/photos/selective-focus-photography-of-woman-running-RAd1nIVB3_Y)
- 빠른 터치 성공 기준: 20초 동안 150회 이상
- 게임별 하루 5회 제한과 남은 참여 횟수 표시, 게임 전용 결과 화면, 행운 레이스 사다리 타기 추가
- 먹이·대화 보상 및 파란색/노란색 모바일 화면 개편
- 현실 활동 카드에 포함한 사진은 Unsplash 이미지이며 assets/에 오프라인 사용용으로 저장
- 보름달/프라이팬 활동은 카메라 촬영본만 Gemini AI로 판정하며 사진 앨범에는 접근하지 않음
- 걷기는 건강 앱/네이티브 걸음 수 연동 전까지 비활성화
- 모바일 동적 뷰포트·안전 영역을 반영해 짧은 화면에서도 목록을 스크롤 가능하게 조정
- 능력치 화면에 진화 도감 추가: 진화 트리, 해금된 초상화, 미발견 캐릭터 물음표 표시
- 진화 도감을 실제 Level1–3 공통 이미지와 Level4–6 네 계열 이미지로 구성하고, Level 4 계열 및 해금 이력을 localStorage에 보존
- Level 1–3 공통 진화 후 힘·지능·센스·운 중 최고 능력치로 분기하며 Level 6을 최종 단계로 표시
- 날짜가 바뀌어도 누적 능력치는 유지하고 일일 에너지/식사/활동 횟수만 초기화
- v0.8의 게임 저장 데이터와 방 꾸미기 데이터 자동 승계
- 사다리 경로를 시작 전 불투명 패널로 가리고, 탭별 에너지 표시·홈 바로가기·활동 잔여 횟수를 정리
- 사다리 가림판을 흰 테두리·노란 배경의 START 버튼으로 통합
- 서비스 워커 캐시 v22 갱신, 기본 캐릭터 이미지는 사전 캐시하고 진화 초상화는 요청 시 캐시

## PC에서 실행
1. VS Code에서 이 `pet-rpg-v9` 폴더를 엽니다.
2. `index.html`을 Live Server로 실행합니다.
3. 이전 화면이 보이면 Ctrl+Shift+R을 누릅니다. 그래도 이전 버전이면 Chrome 개발자도구 > Application > Service Workers에서 localhost의 기존 워커를 Unregister한 뒤 새로고침합니다.

## Cloudflare Pages 모바일 테스트 및 AI 설정
1. 저장소 루트를 Cloudflare Pages에 연결합니다. `index.html`과 `functions/`가 루트에 있으므로 별도 빌드 명령은 비우고 빌드 출력 디렉터리를 `.`로 지정합니다. Git 연동 또는 Wrangler를 사용하세요. Dashboard의 drag-and-drop 업로드는 Pages Functions를 배포하지 않으므로 사용하지 마세요.
   - Wrangler: `npx wrangler login` 후, 새 프로젝트라면 `npx wrangler pages project create`로 프로젝트를 만든 다음 저장소 루트에서 `npx wrangler pages deploy . --project-name=YOUR_PROJECT_NAME`을 실행합니다.
   - Git 연동: 이 저장소를 연결하고 루트 디렉터리를 사용합니다.
2. Settings > Variables and Secrets에 `GEMINI_API_KEY`를 Secret으로 설정하고, 선택 환경변수 `GEMINI_MODEL`에는 사용 가능한 Gemini 모델 ID를 설정합니다. 키를 HTML이나 브라우저 코드에 넣지 마세요.
3. Pages Functions 설정에서 KV namespace를 `MISSION_KV` 이름으로 Production과 Preview 환경 모두에 바인딩합니다. 바인딩 또는 Gemini API 키가 없으면 인증 API는 실패 응답을 반환하며 보상을 지급하지 않습니다.
4. 현재 프런트엔드가 사용하는 경로는 `POST /api/verify-object`와 `POST /api/verify-moon`입니다. `functions/api/judge.js` 및 `/api/judge`는 레거시 경로이며 현재 프런트엔드에서 사용하지 않습니다.
5. 배포된 `https://...pages.dev` 주소를 스마트폰에서 엽니다. 카메라 촬영은 HTTPS에서만 동작합니다. Android Chrome은 메뉴 > 홈 화면에 추가/앱 설치, iPhone은 Safari 공유 > 홈 화면에 추가를 선택합니다.
6. 같은 휴대폰의 같은 브라우저/설치 앱으로 계속 실행하면 저장 데이터가 유지됩니다. 브라우저 데이터/사이트 데이터를 지우거나 다른 브라우저로 바꾸면 저장 내용이 사라질 수 있으므로 테스트 중에는 삭제하지 마세요.

카메라 기능은 직접 촬영한 현재 프레임만 서버로 전송하며 사진 앨범에는 접근하지 않습니다. 오늘의 사물은 한국 시간 날짜로 정하고 서버에서도 날짜와 목표 사물을 검증합니다. AI 요청은 `/api/verify-object` 또는 `/api/verify-moon`을 통해 Gemini로 전달됩니다. 판정 이미지와 Gemini 키는 서버에 저장하거나 로그로 남기지 않습니다.

30분 걷기는 웹 브라우저에서 건강 앱의 걸음 수를 가져올 수 없어 비활성화되어 있습니다. 실제 걸음 수를 쓰려면 별도 네이티브/건강 앱 연동이 필요합니다.

## 저장 데이터 관련
게임 진행은 브라우저의 localStorage에 저장됩니다. 이 버전은 날짜가 바뀌어도 누적 능력치를 보존하고 일일 항목만 초기화합니다. localStorage는 같은 기기·브라우저·사이트 주소별로 분리됩니다. `file://`로 연 HTML과 `http://localhost` Live Server, Cloudflare Pages 주소는 서로 다른 저장 공간을 사용합니다.

## vNext AI 및 캐릭터 설정
- 사물 판정 엔드포인트: `POST /api/verify-object`
- 보름달 판정 엔드포인트: `POST /api/verify-moon`
- 기본 Vision 모델: `gemini-2.0-flash`
- Cloudflare Pages 환경변수: `GEMINI_API_KEY`
- 선택 환경변수: `GEMINI_MODEL`
- KV 바인딩: `MISSION_KV` (Production/Preview에 각각 연결해야 합니다. 미설정 또는 조회/저장 오류 시 API는 503으로 실패하며 보상을 지급하지 않습니다.)
- 촬영 미션 날짜는 `Asia/Seoul` 기준 오늘로 확인하고, 사물 목표도 서버의 동일한 날짜별 목록으로 검증합니다. 게임 에너지와 일일 이용 횟수의 기존 날짜 초기화 기준은 별도로 유지합니다.
- `functions/api/judge.js`와 `/api/judge`는 레거시 경로이며 현재 프런트엔드에서 호출하지 않습니다. 모바일 촬영에는 위의 `/api/verify-object` 및 `/api/verify-moon`을 사용합니다.
- `GEMINI_MODEL`이 설정되어 있으면 해당 값을 사용하고, 비어 있을 때만 `gemini-2.0-flash`를 사용합니다. 모델 식별자와 API 가용성은 Cloudflare 배포 환경에서 확인해야 합니다.
- Gemini 요청은 최대 8초씩 시도하며 HTTP 429, 500, 503에 한해 최초 요청 이후 최대 2회 재시도합니다. 재시도 간격은 `Retry-After` 또는 지수형 대기(최대 1.8초)이며, 최악의 Gemini 대기 시간은 약 27.6초입니다. 프런트엔드 제한은 35초로 두어 약 7.4초의 응답·KV 처리 여유를 둡니다. 재시도 후 과부하, 요청 제한, 시간 초과, API 키/모델 설정, AI 응답 형식 오류를 구분해 반환합니다. 키나 촬영 이미지 원문은 서버 로그에 남기지 않습니다.
- 카메라 확대는 기기 Zoom API를 우선 사용하고, 지원하지 않으면 미리보기와 제출 사진에 함께 적용되는 화면 확대를 사용합니다.
- 보름달 판정: 서버가 한국 시간 기준 오늘 날짜만 검증하고, Gemini가 사진에서 실제 달을 식별한 뒤 달 원반의 밝은 면 비율과 형태를 시각적으로 평가합니다. 실제 달이 확인되고 `fullnessPercent`가 90 이상이면 성공하며, 천문학적 위상 계산이나 외부 천문 데이터는 사용하지 않습니다.
- 안경 캐릭터: `assets/glass_B.png`
- 행복 캐릭터는 현재 `assets/happy_B.png`가 없으므로 결과 화면에서는 기본 빨간 머리띠 삐이로 폴백합니다. 파일을 추가하면 `characterAssets.happy`의 경로를 해당 파일로 변경하면 됩니다.
- 브라우저 localStorage는 다중 기기 중복 지급을 완전히 막지 못합니다. 서버의 `MISSION_KV` 바인딩을 사용하면 IP·날짜·미션별 중복 성공 요청을 제한할 수 있으며, 실제 사용자별 영구 데이터에는 로그인 및 서버 데이터베이스가 필요합니다.

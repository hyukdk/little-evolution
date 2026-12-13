# 삐이 키우기 v1.0 · pet-rpg-v9

## 변경 사항
- 시작 화면을 첨부한 Start 이미지로 교체하고, 홈 잔디 배경·움직이는 삐이·대화 풍선과 에너지 광고 보상 안내 추가
- 모바일 활동 사진의 얼굴/달 구도와 달 밝기를 보정하고, 대화별 능력치 보상·10회 진행률 및 광고 에너지 잔여 횟수 표시 추가
- 파란색 화면 배경에 체크무늬를 적용하고, 사다리 화면에 흐린 배경 이미지 추가
- 미니게임 시작/결과와 배틀 탭에 투명 배경의 빨간 머리띠 삐이를 적용하고 퍼즐 출구 표시를 정렬
- 활동 탭을 능력치별 참여 횟수로 표시하고 걷기 사진을 선글라스 착용 러너로 교체
- 걷기 사진 출처: [Quino Al / Unsplash](https://unsplash.com/photos/selective-focus-photography-of-woman-running-RAd1nIVB3_Y)
- 빠른 터치 성공 기준: 20초 동안 150회 이상
- 게임별 하루 3회 제한과 게임 전용 결과 화면, 행운 레이스 사다리 타기 추가
- 먹이·대화 보상 및 파란색/노란색 모바일 화면 개편
- 현실 활동 카드에 포함한 사진은 Unsplash 이미지이며 assets/에 오프라인 사용용으로 저장
- 보름달/프라이팬 활동은 카메라 촬영본만 Gemini AI로 판정하며 사진 앨범에는 접근하지 않음
- 걷기는 건강 앱/네이티브 걸음 수 연동 전까지 비활성화
- 모바일 동적 뷰포트·안전 영역을 반영해 짧은 화면에서도 목록을 스크롤 가능하게 조정
- 능력치 화면에 진화 도감 추가: 진화 트리, 해금된 초상화, 미발견 캐릭터 물음표 표시
- 날짜가 바뀌어도 누적 능력치는 유지하고 일일 에너지/식사/활동 횟수만 초기화
- v0.8의 게임 저장 데이터와 방 꾸미기 데이터 자동 승계
- 사다리 경로를 시작 전 불투명 패널로 가리고, 탭별 에너지 표시·홈 바로가기·활동 잔여 횟수를 정리
- 사다리 가림판을 흰 테두리·노란 배경의 START 버튼으로 통합
- 서비스 워커 캐시 v17 갱신 및 HTML/JS/CSS 네트워크 우선 처리

## PC에서 실행
1. VS Code에서 이 `pet-rpg-v9` 폴더를 엽니다.
2. `index.html`을 Live Server로 실행합니다.
3. 이전 화면이 보이면 Ctrl+Shift+R을 누릅니다. 그래도 이전 버전이면 Chrome 개발자도구 > Application > Service Workers에서 localhost의 기존 워커를 Unregister한 뒤 새로고침합니다.

## 모바일에서 Wi-Fi 없이 며칠 테스트하기
1. `/functions/api/judge.js`가 배포되도록 Git 연동 또는 Wrangler로 Pages에 배포합니다. Dashboard의 drag-and-drop 업로드는 Pages Functions를 배포하지 않으므로 사용하지 마세요.
   - Wrangler: `npx wrangler login` 후, 새 프로젝트라면 `npx wrangler pages project create`로 프로젝트를 만든 다음 저장소 루트에서 `npx wrangler pages deploy . --project-name=YOUR_PROJECT_NAME`을 실행합니다.
   - Git 연동: 이 저장소를 연결하고 루트 디렉터리를 사용합니다. 별도 빌드 단계가 없는 정적 앱이므로 빌드 출력 디렉터리는 `.`로 지정합니다.
2. Cloudflare Pages 프로젝트의 Settings > Variables and Secrets에 `GEMINI_API_KEY`를 Secret으로 추가합니다. 키를 HTML이나 브라우저 코드에 넣지 마세요. 이 프로젝트는 `/api/judge` Pages Function을 통해 빠른 이미지 판정용 Gemini `gemini-3.5-flash-lite`를 호출합니다.
3. 배포된 `https://...pages.dev` 주소를 스마트폰에서 엽니다. 카메라 촬영은 HTTPS에서만 동작합니다. 스마트폰은 LTE/5G를 사용하면 됩니다.
4. Android Chrome은 메뉴 > 홈 화면에 추가/앱 설치, iPhone은 Safari 공유 > 홈 화면에 추가를 선택합니다.
5. 같은 휴대폰의 같은 브라우저/설치 앱으로 계속 실행하면 저장 데이터가 유지됩니다. 브라우저 데이터/사이트 데이터를 지우거나 다른 브라우저로 바꾸면 저장 내용이 사라질 수 있으므로 테스트 중에는 삭제하지 마세요.

카메라 기능은 촬영 버튼으로 얻은 현재 카메라 프레임만 서버로 전송합니다. 사진 앨범/파일 선택 기능은 사용하지 않습니다. 보름달은 실제 밤하늘의 보름달, 사물은 실물 프라이팬 여부를 AI가 판정합니다. 서버에서 AI 응답은 저장하지 않으며, 판정 요청은 Gemini API로 전달됩니다. Gemini 키를 설정하지 않으면 판정 API는 503 오류를 반환합니다.

30분 걷기는 웹 브라우저에서 건강 앱의 걸음 수를 가져올 수 없어 비활성화되어 있습니다. 실제 걸음 수를 쓰려면 별도 네이티브/건강 앱 연동이 필요합니다.

## 저장 데이터 관련
게임 진행은 브라우저의 localStorage에 저장됩니다. 이 버전은 날짜가 바뀌어도 누적 능력치를 보존하고 일일 항목만 초기화합니다. localStorage는 같은 기기·브라우저·사이트 주소별로 분리됩니다. `file://`로 연 HTML과 `http://localhost` Live Server, Cloudflare Pages 주소는 서로 다른 저장 공간을 사용합니다.

## vNext AI 및 캐릭터 설정
- 사물 판정 엔드포인트: `POST /api/verify-object`
- 보름달 판정 엔드포인트: `POST /api/verify-moon`
- 기본 Vision 모델: `gemini-2.0-flash`
- Cloudflare Pages 환경변수: `GEMINI_API_KEY`
- 선택 환경변수: `GEMINI_MODEL`
- 선택 KV 바인딩: `MISSION_KV`
- 천문 계산: 서버에서 촬영일의 달 연령과 보름달 근접도를 간단한 synodic month 계산으로 확인합니다. 현재는 외부 천문 API 키가 필요 없는 계산 방식이며, 외부 관측소 데이터가 필요한 지역별 정확 관측 판정은 아직 구현 범위 밖입니다.
- 안경 캐릭터: `assets/glass_B.png`
- 행복 캐릭터는 현재 `assets/happy_B.png`가 없으므로 결과 화면에서는 기본 빨간 머리띠 삐이로 폴백합니다. 파일을 추가하면 `characterAssets.happy`의 경로를 해당 파일로 변경하면 됩니다.
- 브라우저 localStorage는 다중 기기 중복 지급을 완전히 막지 못합니다. 서버의 `MISSION_KV` 바인딩을 사용하면 IP·날짜·미션별 중복 성공 요청을 제한할 수 있으며, 실제 사용자별 영구 데이터에는 로그인 및 서버 데이터베이스가 필요합니다.

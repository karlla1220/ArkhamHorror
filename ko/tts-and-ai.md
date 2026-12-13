# TTS와 AI 추천 설정 (배포·개발)

외부 서비스 둘을 어디에 어떻게 넣는지 정리합니다.

- **나레이션 음성(TTS):** 이야기 문단을 읽어 줍니다.
- **덱 향상 AI 추천(advisor):** 덱 향상 화면의 추천 교체안을 만듭니다.

둘 다 없어도 게임은 돌아갑니다. TTS가 없으면 소리만 안 나고, advisor가 없으면 덱 향상 화면의 AI 부분만 숨습니다.

## 한눈에

| | TTS | AI 추천 (advisor) |
|---|---|---|
| 브라우저가 부르는 주소 | `/tts` (POST) | `/advisor/...` |
| 실제 서버 | spark의 Qwen3-TTS, 포트 8120 (인증 없음). LAN `192.168.50.192`, Tailscale `100.84.34.99` | 저장소 `advisor/` (Node), 모델은 외부 API |
| 배포에서 | web의 nginx가 중계 (`ko/macmini/nginx/server/tts.conf`) | compose 서비스 `advisor`, 프로필로만 켬 |
| 개발(vite)에서 | vite 프록시가 바로 넘김 (`TTS_URL`) | vite 프록시 → `127.0.0.1:8790` (직접 띄움) |
| 비밀값 | 없음 (LAN 전용) | 모델 제공자 API 키, `JWT_SECRET` |
| 로그인 확인 | nginx가 `/api/v1/whoami`로 | advisor가 로그인 토큰 서명을 `JWT_SECRET`으로 |

## 비밀값 원칙

- API 키는 **`.env` 파일에만** 둡니다. 루트 `.gitignore`가 모든 경로의 `.env`를 막으니 커밋되지 않습니다. 파일 권한은 `chmod 600`.
  - 배포: `~/arkham-deploy/src/.env` (compose가 읽음)
  - 개발: `advisor/.env` (`npm start`가 읽음)
- 키를 코드, compose 파일, 문서, 커밋 메시지에 쓰지 않습니다. compose 파일에는 `${키:-}` 자리만 있습니다.
- `JWT_SECRET`은 백엔드와 advisor가 **같은 값**이어야 합니다. 다르면 advisor가 모든 요청을 401로 막습니다.
  - 배포에서는 `.env`의 `JWT_SECRET` 하나가 web과 advisor에 같이 들어갑니다.
  - 둘 다 이 값이 없으면 같은 공개 상수(`backend/arkham-api/config/settings.yml`)로 돌아갑니다. 개발에서는 그대로 맞고, 배포에서는 반드시 넣습니다.

## AI 추천 — 배포 (맥미니)

지금 배포 `.env`에는 advisor 설정이 없어서 AI는 꺼져 있습니다. 켜는 순서:

1. `~/arkham-deploy/src/.env`에 더합니다. 기본 모델 둘을 쓰면 키 두 개면 됩니다.

   ```
   COMPOSE_PROFILES=advisor
   GOOGLE_GENERATIVE_AI_API_KEY=<키>   # 추천 모델: 기본 google:gemini-4-hydrogen
   OPENROUTER_API_KEY=<키>             # 번역 모델: 기본 openrouter:google/gemma-4-31b-it
   ```

2. 빌드하고 띄웁니다.

   ```sh
   cd ~/arkham-deploy/src
   docker compose build advisor && docker compose up -d
   ```

3. 확인: `curl -s http://127.0.0.1:3000/advisor/health` → `{"model":"google:gemini-4-hydrogen"}`.
   502가 나오면 advisor가 안 떠 있는 것입니다(`docker compose logs advisor`).

`advisor`는 포트를 열지 않습니다. 브라우저는 web의 nginx(`prod.nginxconf`의 `/advisor/`)를 거쳐서만 닿습니다.

### 바꿀 수 있는 값 (`.env`)

| 변수 | 기본(compose) | 뜻 |
|---|---|---|
| `ADVISOR_MODEL` | `google:gemini-4-hydrogen` | 추천 모델. `제공자:모델` |
| `ADVISOR_TRANSLATE_MODEL` | `openrouter:google/gemma-4-31b-it` | 영어 답을 한국어로 옮기는 모델. 비우면 추천 모델이 번역도 함 |
| `ADVISOR_THINKING` | `high` | 추천 호출의 생각 정도 `low`/`medium`/`high`. 번역은 늘 low |
| `ADVISOR_MAX_CALLS` | `5` | 같은 조사자·같은 향상 창에서 받는 요청 수 상한(캐시 적중은 안 셈) |
| `ADVISOR_CACHE_MAX` | `2000` | 답 캐시 최대 건수(볼륨 `advisor-cache`, 30일) |
| `ADVISOR_DUMP_PROMPT` | (없음) | `-`면 모델에 보내는 프롬프트를 advisor 로그에 씀 |

제공자와 필요한 키:

| `제공자:` | 키 변수 |
|---|---|
| `google:` | `GOOGLE_GENERATIVE_AI_API_KEY` |
| `anthropic:` | `ANTHROPIC_API_KEY` |
| `openai:` | `OPENAI_API_KEY` |
| `deepseek:` | `DEEPSEEK_API_KEY` |
| `openrouter:<vendor/model>` | `OPENROUTER_API_KEY` |
| `compatible:<모델>` | `ADVISOR_BASE_URL`, `ADVISOR_API_KEY` (OpenAI 호환 서버) |

- 쓰는 제공자의 키만 있으면 됩니다.
- 모델이나 키만 바꿀 때는 `.env`를 고치고 `docker compose up -d advisor`.
- 코드(advisor 또는 `frontend/src/arkham/deckUpgrade/`)가 바뀌었을 때는 `docker compose build advisor`부터. advisor 이미지는 이 규칙 코드와 카드 데이터를 함께 묶습니다.
- 끄려면 `.env`에서 `COMPOSE_PROFILES=advisor`를 지우고 `docker compose stop advisor`.

### 비용과 호출

- 한 번의 추천은 Gemini 4 Hydrogen, high 기준 약 $0.14, 45~50초입니다.
- 캠페인 계속 화면이 뜨면 각 좌석이 자기 조사자 것을 미리 요청합니다. 덱 향상 화면은 열릴 때 한 번 자동으로 요청하는데, 보통 캐시가 바로 답합니다. 버튼은 실패했을 때의 "다시 시도"뿐입니다.
- 같은 요청은 캐시(SQLite 볼륨)가 답하므로 다시 돈이 들지 않습니다.

## AI 추천 — 개발 (vite)

vite 개발 서버는 `/advisor/`를 `127.0.0.1:8790`으로 넘깁니다(`frontend/vite.config.js`). advisor를 직접 띄웁니다.

1. `advisor/.env`를 만듭니다(`chmod 600`). 개발에서는 compose 기본값이 없으니 **모델도 직접** 적습니다.

   ```
   ADVISOR_MODEL=google:gemini-4-hydrogen
   ADVISOR_TRANSLATE_MODEL=openrouter:google/gemma-4-31b-it
   ADVISOR_THINKING=low            # 개발 중엔 빠르고 싸게
   GOOGLE_GENERATIVE_AI_API_KEY=<키>
   OPENROUTER_API_KEY=<키>
   # JWT_SECRET=...                # 개발 백엔드에 JWT_SECRET을 줬다면 같은 값
   ```

2. 빌드하고 띄웁니다. `deckUpgrade/` 규칙 코드나 advisor를 고쳤으면 `npm run build`를 다시 합니다.

   ```sh
   cd advisor
   npm ci
   npm run build
   npm start          # advisor on :8790 using google:gemini-4-hydrogen
   ```

3. 확인
   - `curl -s http://127.0.0.1:8790/health`
   - 샘플 요청(롤랜드, 4 XP)을 줄마다 시간과 함께 찍기: `node scripts/try.mjs`. advisor에 `JWT_SECRET`을 줬다면 같은 값을 환경 변수로 넘깁니다.
   - 테스트(모델 호출 없음): `npm test`

- 답 캐시는 `advisor/dist/advisor-cache.sqlite`에 쌓입니다. 프롬프트를 고친 뒤 새 답을 보려면 이 파일을 지웁니다.
- advisor를 안 띄우면 덱 향상 화면에서 AI 부분만 숨고 나머지는 그대로 됩니다.

## TTS — 배포

- spark의 Qwen3-TTS(포트 8120, 인증 없음)를 web의 nginx가 `/tts`로 중계합니다. 설정은 `ko/macmini/nginx/server/tts.conf`, 캐시 영역은 `ko/macmini/nginx/http/tts.conf`.
- 배포 nginx는 spark의 **Tailscale 주소**(`100.84.34.99`)로 닿습니다. colima VM에서는 LAN 주소 `192.168.50.192`가 막히기 때문입니다(macOS 로컬 네트워크 권한).
- 로그인한 사람만 통과합니다(nginx가 `/api/v1/whoami`로 확인).
- 같은 문장은 한 번만 만들어 `TTS_CACHE_DIR`(기본 `~/arkham-deploy/tts-cache`)에 저장하고 모든 좌석이 그 파일을 받습니다. 캐시를 지우면 다시 만듭니다.
- 비밀값은 없습니다. 대신 TTS 서버는 LAN 밖에 열면 안 됩니다. 밖에서는 이 nginx만 거치게 둡니다.
- 서버 주소가 바뀌면 `nginx/server/tts.conf`의 `proxy_pass`를 고치고 `docker compose up -d`로 web을 다시 띄웁니다(이 폴더는 이미지가 아니라 마운트라 빌드는 필요 없음).
- 목소리·말투는 프론트에 있습니다(`frontend/src/arkham/narration.ts`의 `VOICE`). 바꾸면 요청 본문이 달라지므로 캐시도 새로 쌓입니다.

## TTS — 개발 (vite)

- vite가 `/tts`를 `TTS_URL`(기본 `http://192.168.50.192:8120`)의 `/v1/audio/speech`로 바로 넘깁니다. 인증과 캐시는 없습니다.
- 다른 TTS 서버를 쓰려면 `TTS_URL=http://<주소>:<포트> npm run dev`. OpenAI 호환 `/v1/audio/speech`에 `response_format: pcm`, 스트리밍을 지원해야 합니다.
- LAN 밖(예: 노트북을 밖에서)에서는 spark에 닿지 않아 소리만 안 납니다.

## 문제가 생기면

| 증상 | 볼 곳 |
|---|---|
| 덱 향상에 "AI 추천을 쓸 수 없어요" | advisor가 안 떠 있음(404/502). 배포 `docker compose ps advisor`, 개발 `npm start` 창 |
| AI 오류 401 | 백엔드와 advisor의 `JWT_SECRET`이 다름 |
| AI 오류 429 | `ADVISOR_MAX_CALLS`에 걸림. 같은 창에서 다시 시도를 너무 많이 누름 |
| advisor가 바로 죽음 | `ADVISOR_MODEL` 형식(`제공자:모델`) 또는 키 누락. 로그 첫 줄에 이유가 나옴 |
| 나레이션이 조용함 | spark TTS에 닿는지 `curl -s -o /dev/null -w '%{http_code}' -X POST http://100.84.34.99:8120/v1/audio/speech` (배포 nginx가 쓰는 주소) |

# 맥미니에서 Docker로 서빙하기

저장소 루트의 `docker-compose.yml`(db, migrate, web)과 `Dockerfile`(프론트, 백엔드, nginx를 이미지 하나로)을 그대로 쓰고, 다른 점만 `compose.yml`로 덧씌웁니다.
이미지는 맥미니에서 직접 빌드합니다(arm64). 레지스트리는 쓰지 않고, 이 이미지는 amd64인 TrueNAS에서 돌지 않습니다.

## 폴더

```
~/arkham-deploy/src        private(Forgejo)의 배포 전용 클론. 개발 체크아웃(~/ArkhamHorror)과 별개
~/arkham-deploy/src/.env   COMPOSE_FILE, IMG_DIR, KO_IMG_DIR, JWT_SECRET, FORGEJO_TOKEN (gitignore, 600)
~/arkham-deploy/src/config/postgres_password.txt   DB 비밀번호 (gitignore)
~/arkham-deploy/img        영어 카드 이미지 + 커스텀 카드 아트/리포트 (web이 씀)
~/arkham-ko-cards/out_nwm/ko   한국어 카드 이미지. 읽기 전용으로 dist/img/arkham/ko 에 마운트
~/arkham-deploy/thumbs     카드 썸네일(scripts/card-thumbs.mjs가 만듦). dist/img/arkham/thumbs 에 마운트
```

`frontend/public/img/arkham/web`(커밋된 웹용 축소본)은 IMG_DIR이 빌드의 img/를 가리므로 클론에서 따로 마운트합니다.

`.env` 예:

```
COMPOSE_PROJECT_NAME=arkham
COMPOSE_FILE=docker-compose.yml:ko/macmini/compose.yml
IMG_DIR=/Users/karlla/arkham-deploy/img
KO_IMG_DIR=/Users/karlla/arkham-ko-cards/out_nwm/ko
THUMBS_DIR=/Users/karlla/arkham-deploy/thumbs
JWT_SECRET=<openssl rand -hex 32>
FORGEJO_TOKEN=<pull용 토큰>
```

## 처음 한 번

1. colima VM을 빌드할 수 있는 크기로 키웁니다. 기본값(2 CPU, 2GB)으로는 GHC 빌드가 메모리 부족으로 죽습니다.
   `brew install docker-buildx docker-compose` 후 `~/.docker/config.json`에 `"cliPluginsExtraDirs": ["/opt/homebrew/lib/docker/cli-plugins"]`를 넣고,
   `colima stop && colima start --cpu 8 --memory 16 --disk 120`.
   buildx가 필요한 이유: Dockerfile의 `RUN --mount=type=cache`와 `TARGETARCH`는 BuildKit에서만 동작합니다(없으면 x86_64 ghcup을 받아 실패).
2. 클론: `git -c http.extraHeader="Authorization: token $FORGEJO_TOKEN" clone -b frontend-ux-redesign https://forge.duckd.uk/karlla/ArkhamHorror.git ~/arkham-deploy/src`
3. 영어 이미지: `cp -cR ~/ArkhamHorror/frontend/public/img ~/arkham-deploy/img` (APFS 복제라 디스크를 더 쓰지 않습니다) 후 `img/arkham/ko`는 지웁니다(마운트가 대신합니다).
4. `config/postgres_password.txt`와 `.env`를 만듭니다.
5. `docker compose build web` (처음은 오래 걸립니다), `docker compose up -d`.

## 업데이트

```sh
cd ~/arkham-deploy/src
set -a && . ./.env && set +a
git -c credential.helper= -c http.extraHeader="Authorization: token $FORGEJO_TOKEN" pull --ff-only
docker compose build web && docker compose up -d
```

`up`은 migrate를 먼저 끝내고 web을 바꿉니다. web은 컨테이너를 바꾸는 동안만 멈춥니다.

카드 이미지(영어나 한국어)가 늘거나 바뀌었으면 썸네일을 다시 만듭니다. 카드마다 네 크기(긴 변 75·150·300·600)를 `thumbs/<크기>/`에 만들고, 바뀐 카드만 새로 만듭니다. 웹 재시작은 필요 없습니다:

```sh
cd ~/ArkhamHorror/frontend   # sharp를 씁니다(npm install 후)
CARDS_DIR=~/arkham-deploy/img/arkham/cards KO_CARDS_DIR=~/arkham-ko-cards/out_nwm/ko/cards \
  THUMBS_DIR=~/arkham-deploy/thumbs node scripts/card-thumbs.mjs
```

한국어 카드 이미지를 새로 구웠다면 `frontend/src/digests/ko.json`을 다시 만들어 커밋하고 private에 올린 뒤 위 순서를 밟습니다. 프론트는 이 목록에 있는 카드만 `/img/arkham/ko/`에서 찾으므로, 이미지만 늘려서는 화면이 바뀌지 않습니다.

## 덱 향상 AI 추천 (advisor, 선택)

`advisor`(저장소 `advisor/`)는 compose 프로필로만 뜹니다. 끄면 덱 향상 화면의 AI 부분만 숨고 나머지는 그대로입니다.
`.env`에 더합니다 (모델은 `제공자:모델`, 키는 그 제공자 것만 있으면 됩니다):

```
COMPOSE_PROFILES=advisor
GOOGLE_GENERATIVE_AI_API_KEY=<키>   # 추천: 기본 ADVISOR_MODEL=google:gemini-4-hydrogen
OPENROUTER_API_KEY=<키>             # 번역: 기본 ADVISOR_TRANSLATE_MODEL=openrouter:google/gemma-4-31b-it
# 바꾸려면 ADVISOR_MODEL / ADVISOR_TRANSLATE_MODEL=<제공자:모델> (anthropic:, google:, openai:, deepseek:,
#   openrouter:<vendor/model>, compatible:<모델> + ADVISOR_BASE_URL/ADVISOR_API_KEY) 과 그 제공자의 키.
# 선택: ADVISOR_MAX_CALLS=5 (향상 한 번에 조사자당 요청 수)
```

모델에 보내는 프롬프트를 보려면 `ADVISOR_DUMP_PROMPT=-`(advisor 로그로)를 더합니다.
받은 추천은 볼륨 `advisor-cache`(`/data/advisor-cache.sqlite`)에 남아 재시작 뒤에도 같은 요청에 바로 답합니다(최대 `ADVISOR_CACHE_MAX`=2000건, 30일).
추천 호출의 생각 정도는 `ADVISOR_THINKING=low|medium|high`, compose 기본값은 high입니다(Gemini 4 Hydrogen, 후보 469장 측정: 첫 추천/마지막 글이 low 15/20초, medium 26/35초, high 45/51초).
빌드와 실행은 `docker compose build web advisor && docker compose up -d`. 모델만 바꿀 때는 `.env`를 고치고 `docker compose up -d advisor`.
브라우저는 web의 nginx를 거쳐 `/advisor/`로 닿고, advisor는 로그인 토큰의 서명만 web과 같은 `JWT_SECRET`으로 확인합니다(백엔드에 묻지 않음). `.env`의 `JWT_SECRET`이 advisor에도 그대로 넘어갑니다.

## WSL DB 옮기기

WSL에서 `pg_dump ... | gzip > arkham.sql.gz`로 덤프를 받아 맥미니로 옮긴 뒤(`tailscale file cp`):

```sh
cd ~/arkham-deploy/src
docker compose stop web
docker compose exec -T db psql -U arkham_pg_user -d arkham-horror-backend -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;'
gunzip -c ~/arkham.sql.gz | docker compose exec -T db psql -q -U arkham_pg_user -d arkham-horror-backend
docker compose up -d     # 덤프 이후의 migration은 migrate가 채웁니다
```

## 접속

- LAN: `3000`번 포트가 모든 인터페이스에 열립니다. 내부 리버스 프록시는 `<맥미니 LAN IP>:3000`으로 연결합니다(WebSocket 업그레이드 헤더를 넘겨야 합니다).
- 외부: `tailscale funnel --bg 3000` → `https://duckhyun-macmini.<tailnet>.ts.net`. 끄려면 `tailscale funnel --https=443 off`.
- 지금 서빙 중인 커밋: `git -C ~/arkham-deploy/src log -1`.

## 나레이션 음성(TTS) 중계

이야기 문단을 읽는 목소리는 LAN의 spark에 있는 Qwen3-TTS 서버(`http://192.168.50.192:8120`, 인증 없음)가 만듭니다. 플레이어 브라우저는 그 서버에 직접 닿지 않고, 이 사이트의 `/tts`를 거칩니다(`nginx/server/tts.conf`).

- 로그인한 사람만 통과합니다(nginx가 `/api/v1/whoami`로 확인).
- 같은 문장은 한 번만 만들어 `~/arkham-deploy/tts-cache`(`TTS_CACHE_DIR`)에 저장하고, 모든 좌석이 그 파일을 받습니다. 캐시를 지우면 다시 만듭니다.
- 서버 주소가 바뀌면 `nginx/server/tts.conf`의 `proxy_pass`를 고치고 `docker compose up -d`로 web을 다시 띄웁니다.
- 개발 서버(vite)는 `/tts`를 같은 주소로 바로 넘깁니다(`TTS_URL`로 바꿀 수 있음, 인증·캐시 없음).

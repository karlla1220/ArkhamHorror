# 한국어판 운영 메모 (`ko/`)

이 포크(karlla1220/ArkhamHorror)의 `main`을 한국어 번역과 함께 서빙하기 위한 스크립트와 설명입니다.
백엔드는 업스트림 공개 이미지(`halogenandtoast/arkham-horror`)를 그대로 쓰고, 프런트엔드만 이 포크에서 빌드해 이미지 안의 프런트를 대신합니다.

| 파일 | 용도 |
|---|---|
| [`truenas/`](truenas/README.md) | **실제 서빙.** TrueNAS Custom App(compose 하나)입니다. 실행할 때마다 `origin/main`을 받아 빌드합니다. |
| [`macmini/`](macmini/README.md) | 맥미니 Docker 서빙. 루트 compose에 덧씌우는 설정이고, 이미지를 맥미니에서 직접 빌드하며 한국어 카드 이미지를 마운트합니다. |
| [`tts-and-ai.md`](tts-and-ai.md) | 나레이션 음성(TTS)과 덱 향상 AI 추천(advisor)을 배포·개발에서 켜는 법, API 키 넣는 곳. |
| `update.sh` | WSL 로컬 스택용. 체크아웃을 `origin/main`으로 맞추고(ff-only) 다시 빌드합니다. |
| `build-frontend.sh` | WSL 로컬 스택용. 체크아웃 그대로 `frontend/dist`를 빌드합니다(필요하면 카드 번역 임포트까지). |

## 서빙 규칙

- 서빙되는 것은 포크의 **`main` 하나**입니다. 화면에 나와야 할 것은 프런트 수정이든 번역이든 `main`에 병합해서 push합니다.
- 서빙 쪽(TrueNAS 앱, `update.sh`)은 병합하지 않습니다. `origin/main`을 받아 빌드만 합니다.
- 반영: `main`에 push → TrueNAS에서 앱 **Stop → Start** → 브라우저 새로고침. 자세한 내용은 [`truenas/README.md`](truenas/README.md)를 봅니다.

## 번역 파일

| 대상 | 파일 | 화면까지 가는 길 |
|---|---|---|
| 카드 (공식 번역이 없는 칸, 공식 오역 수정) | `frontend/translation-overrides/ko.json` | 임포터 → `frontend/public/cards_ko.json`(커밋됨) → 빌드 → `dist/cards/cards_ko.json(.gz/.br)` |
| 시나리오·UI 문자열 | `frontend/src/locales/ko/**` | 빌드 때 vite가 `dist/assets/*.js`에 넣음 |

- `ko.json`은 `[{ "code": "04238", "back_text": "…" }, …]` 형식의 배열입니다.
- `code` 외에 쓸 수 있는 키는 `name subname text traits flavor slot back_name back_subname back_text back_traits back_flavor customization_text customization_change`뿐입니다. 같은 code가 두 번 나오거나 다른 키가 있으면 임포트가 멈춥니다.
- 공식 한국어 번역은 [Kamalisk/arkhamdb-json-data](https://github.com/Kamalisk/arkhamdb-json-data)에서 가져옵니다. `ko.json`은 그 위에 덮어쓰는 보정입니다.
- **빌드는 커밋된 `cards_ko.json`을 그대로 씁니다**(TrueNAS 앱도, `update.sh`도 다시 임포트하지 않습니다). 그래서 `ko.json`을 고치면 `cards_ko.json`도 다시 만들어 같은 커밋에 넣어야 합니다.

```bash
# frontend/ 에서 (arkhamdb-json-data 체크아웃 필요)
node scripts/import-card-translations.cjs \
  --source <arkhamdb-json-data 경로> --source-locale ko --output-lang ko
git add translation-overrides/ko.json public/cards_ko.json   # locales/ko/** 도 바뀌었으면 함께
git commit
# 번역 브랜치에서 했다면 main에 병합해 push
```

## WSL 로컬 스택 (미리보기·개발용)

```
~/ArkhamHorror            이 포크의 체크아웃 (origin = karlla1220, upstream = halogenandtoast)
~/arkhamdb-json-data      카드 영어 원문 + 공식 한국어
~/arkham-horror           도커 실행 폴더 (docker-compose.yml, DB 비밀번호, 카드 이미지)
```

`~/arkham-horror`의 compose는 `~/ArkhamHorror`를 직접 씁니다.

- `web`은 `~/ArkhamHorror/frontend/dist`를 마운트합니다. 그래서 빌드만 다시 하면 재시작 없이 바뀝니다(강력 새로고침 Ctrl+Shift+R).
- `migrate`는 `~/ArkhamHorror/migrations`와 `migrate.sh`를 씁니다. 그러니 체크아웃해 둔 브랜치의 migration이 적용됩니다.

```bash
~/ArkhamHorror/ko/update.sh            # origin/main 으로 맞추고 빌드 (새 커밋이 없으면 건너뜀, --force 로 강제)
~/ArkhamHorror/ko/update.sh <브랜치>    # 병합 전 브랜치를 그대로 미리 보기
~/ArkhamHorror/ko/build-frontend.sh --skip-import   # 체크아웃을 바꾸지 않고 지금 상태로 빌드
```

주의할 점:

- **`update.sh`는 `~/ArkhamHorror`의 체크아웃 자체를 그 브랜치로 바꿉니다.**
  - 같은 폴더에서 다른 브랜치로 작업 중이면 그 작업 브랜치에서 빠져나옵니다. 그럴 때는 작업을 커밋해 두거나 `build-frontend.sh`를 씁니다.
  - 추적 파일에 커밋하지 않은 변경이 있으면 `update.sh`는 멈춥니다.
  - 로컬 브랜치가 `origin`과 갈라져 있어도 ff가 안 되어 멈춥니다.
- `build-frontend.sh`를 인자 없이 돌리면 임포트까지 해서 `public/cards_ko.json`이 바뀝니다. 커밋할 게 아니라면 `git checkout -- frontend/public/cards_ko.json`으로 되돌립니다.
- 도커가 꺼져 있었다면 `cd ~/arkham-horror && docker compose up -d`로 켭니다.
- 카드 이미지를 받거나 갱신하려면 `cd ~/arkham-horror && docker compose run --rm fetch-images`를 씁니다. 이미 있는 파일은 건너뜁니다.

## 판 맞추기 (업스트림 갱신)

백엔드 이미지, 프런트엔드, migration이 같은 업스트림 커밋에서 나와야 합니다. 백엔드만 앞서가면 필요한 DB 테이블이 없어 게임이 멈춥니다.

1. 포크의 `main`에 `upstream/main`을 병합하고 push합니다.
2. 백엔드 이미지를 같은 시점으로 올립니다.
   - **TrueNAS**: `WEB_IMAGE`의 digest를 새 이미지로 바꾸고 앱을 다시 시작합니다. 같은 실행에서 migration이 먼저 적용됩니다.
   - **WSL**: `cd ~/arkham-horror && docker compose pull web && docker compose up -d`를 실행한 뒤 `~/ArkhamHorror/ko/update.sh`를 돌립니다.

## 확인

- TrueNAS: `http://<NAS>:3000/build.txt`에 서빙 중인 브랜치와 커밋이 나옵니다.
- `curl -sI -H 'Accept-Encoding: br' http://<서버>:3000/cards/cards_ko.json`을 실행하면 200과 `Content-Encoding: br`이 나와야 합니다.
- 카드 11515(The Drowned City의 조우 카드) 이름이 "포화에 휘말리다"로 나와야 합니다.
- 언어를 한국어로 두고 시나리오를 시작하면 도입문이 locales 번역대로 나와야 합니다.

## 하지 말 것

- `translation-overrides/ko.json`이나 `locales/ko`를 컨테이너에 마운트하지 않습니다. 실행 중에는 아무도 읽지 않습니다.
- `dist`의 `cards_ko.json`만 손으로 바꾸지 않습니다. nginx가 옆에 있는 예전 `.br`/`.gz`를 먼저 보냅니다. 항상 빌드로 만듭니다.
- `frontend/node_modules`를 WSL이나 Windows의 npm으로 설치하지 않습니다. 빌드 컨테이너(alpine)용 바이너리가 들어 있습니다.

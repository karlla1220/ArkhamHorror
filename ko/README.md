# 한국어 번역 적용 (main에서 서빙)

백엔드는 공개 이미지 `halogenandtoast/arkham-horror:latest`를 그대로 쓰고,
프런트엔드만 이 포크에서 빌드해 컨테이너의 `frontend/dist`를 덮는다.

```
~/ArkhamHorror            이 포크 (origin = karlla1220, upstream = halogenandtoast)
~/arkhamdb-json-data      카드 영어 원문 + 공식 한국어 (Kamalisk/arkhamdb-json-data)
~/arkham-horror           도커 실행 폴더 (DB, 카드 이미지, docker-compose.yml)
```

## 번역 파일을 두는 곳

| 대상 | 파일 | 반영 경로 |
|---|---|---|
| 카드 (공식 번역 없는 칸, 공식 오역 수정) | `frontend/translation-overrides/ko.json` | 임포터 → `public/cards_ko.json` → `dist/cards/cards_ko.json(.gz/.br)` |
| 시나리오·UI 문자열 | `frontend/src/locales/ko/**` | vite가 `dist/assets/*.js`에 넣음 |

`translation-overrides/ko.json`은 `[{ "code": "04238", "back_text": "…" }, …]` 형식의 배열.
`code` 외 키는 `name subname text traits flavor slot back_name back_subname back_text
back_traits back_flavor customization_text customization_change`만 허용된다.
겹치는 code가 있거나 다른 키가 있으면 임포트가 멈춘다.

## 반영 순서

번역 쪽과 서빙 쪽이 나뉜다. 서빙되는 것은 포크의 `main`이다. 프런트 수정도
번역도 `main`에 들어가야 화면에 나온다. 병합은 번역 쪽(또는 사람)이 하고,
서빙 쪽은 병합하지 않는다.

**번역 쪽** (번역 에이전트): 번역 브랜치에서 `ko.json`을 고치고 `cards_ko.json`을
다시 만들어 함께 커밋한 뒤, `main`에 병합해 push한다(또는 `main`에 바로 커밋).

```bash
cp <BGTrans 결과>/ko.json frontend/translation-overrides/ko.json
cd frontend && node scripts/import-card-translations.cjs \
  --source <arkhamdb-json-data> --source-locale ko --output-lang ko
git add translation-overrides/ko.json public/cards_ko.json   # locales/ko/** 도 있으면 함께
git commit && git push origin <번역 브랜치>
git checkout main && git pull --ff-only && git merge --no-edit <번역 브랜치> && git push origin main
```

**서빙 쪽** (이 WSL): `origin/main`을 받아서 다시 빌드만 한다. 병합하지 않는다.

```bash
~/ArkhamHorror/ko/update.sh      # main: fetch → ff-only → build-frontend.sh --skip-import
# 브라우저에서 강력 새로고침 (Ctrl+Shift+R)
```

병합 전 번역 브랜치를 미리 보고 싶으면 `ko/update.sh <번역 브랜치>`. 다시
`ko/update.sh`를 돌리면 `main`으로 돌아온다. 로컬 `main`이 `origin/main`과 갈라져
있으면(여기서 따로 커밋했다면) ff가 안 되어 멈춘다.

`update.sh`는 커밋된 `cards_ko.json`을 그대로 쓴다(다시 임포트하지 않음).
로컬에서 임포트까지 직접 해 보려면 `ko/build-frontend.sh`(인자 없이)를 쓰되,
그러면 `public/cards_ko.json`이 바뀌므로 다음 `update.sh` 전에
`git checkout -- frontend/public/cards_ko.json`으로 되돌린다.

웹 컨테이너는 `frontend/dist`를 직접 마운트하므로 재시작이 필요 없다.
도커가 꺼져 있었다면 `cd ~/arkham-horror && docker compose up -d`.

## 판 맞추기

백엔드 이미지와 프런트엔드가 같은 upstream 커밋이어야 화면과 엔진이 어긋나지 않는다.

upstream 병합도 `main`에 해서 push한다(서빙 쪽 로컬에서만 병합하면
다음 `update.sh`의 ff-only가 막힌다). 그다음 서빙 쪽에서:

```bash
cd ~/arkham-horror && docker compose pull web && docker compose up -d
~/ArkhamHorror/ko/update.sh
```

## 확인

- `curl -sI -H 'Accept-Encoding: br' http://localhost:3000/cards/cards_ko.json`
  → 200, `Content-Encoding: br`
- 카드 11515 (The Drowned City) 이름이 "포화에 휘말리다"
- 언어를 한국어로 두고 시나리오 시작 → 도입문이 locales 번역대로

## 하지 말 것

- `translation-overrides/ko.json`이나 `locales/ko`를 컨테이너에 마운트 — 실행 중에는 아무도 읽지 않는다.
- `cards_ko.json`만 손으로 바꾸기 — nginx가 옆의 예전 `.br`/`.gz`를 먼저 보낸다. 항상 빌드로 만든다.
- `frontend/node_modules`를 WSL/Windows의 npm으로 설치 — 빌드 컨테이너(alpine)용 바이너리가 들어 있다.

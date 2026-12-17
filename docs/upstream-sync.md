# 업스트림 동기화 가이드 (`official/main`)

업스트림(`official/main` = `halogenandtoast/ArkhamHorror`)의 새 카드·시나리오·규칙 수정·로비/도구 기능을 주기적으로 가져오면서, 우리 UX 개편 화면이 자동 머지로 조용히 깨지거나 오염되지 않도록 유지하는 절차입니다.

---

## 1. 격리 구조

| 영역 | 우리 커스텀 위치 | 업스트림 원본 위치 | 동기화 방식 |
|---|---|---|---|
| **Backend** | `backend/arkham-api/library/FrontendUx.hs`<br>`backend/arkham-api/tests/FrontendUxSpec.hs` | 그 외 `backend/` 전체<br>(8개 파일에 1~4줄 훅만 유지) | `git merge`로 자동 흡수 (충돌 0건 목표) |
| **Frontend 공유 레이어** | `frontend/src/arkham/interpreter/`<br>`frontend/src/arkham/composables/`<br>`frontend/src/arkham/deckUpgrade/` | `arkham/types/`, `api.ts`, `locales/`, 로비·덱·카드빌더·SSO 뷰 | `git merge`로 공유·자동 흡수 |
| **Frontend 게임보드 UI** | `frontend/src/arkham/ux/Game.vue`<br>`frontend/src/arkham/ux/components/*` | `frontend/src/arkham/views/Game.vue`<br>`frontend/src/arkham/components/*` (원본 유지) | 머지 후 **업스트림 커밋/그룹별 미러 커밋**으로 필요한 픽스만 `ux/`에 반영 |

- 게임 라우트(`/games/:gameId`, `/admin/games/:gameId`, `/games/:gameId/spectate`)는 `frontend/src/arkham/routes/index.ts`에서 `@/arkham/ux/Game.vue`를 가리킵니다.
- `frontend/src/arkham/ux/`는 `git mv`로 이동한 뒤 별도 커밋으로 원본을 복원했으므로, `git log --follow frontend/src/arkham/ux/Game.vue`로 과거 UX 이력을 끊김 없이 추적할 수 있습니다.

---

## 2. 기본 원칙

1. **`main`은 `rebase`하지 않고 `merge`합니다.**
   - `main`은 장기 포크이며 여러 워크트리·브랜치의 기준이므로 `git rebase official/main`은 사용하지 않습니다.
   - `git merge official/main`을 쓰면 공통 조상(merge-base)이 매번 전진하여 다음 동기화 때도 이후 변경분만 깔끔하게 합쳐집니다.
2. **머지 커밋과 UX 이식 커밋을 분리합니다.**
   - 머지 커밋에는 순수 업스트림 반영과 공유 파일 충돌 해소만 담습니다.
   - 업스트림의 게임보드 변경 중 우리 UX에 필요한 것은 **미러 커밋**으로 따로 쌓습니다(`ux(mirror <sha>): ...`).
3. **무충돌 자동 머지도 반드시 트리아지합니다.**
   - `git merge`가 충돌 없이 통과하더라도, 업스트림이 `types/`, `api.ts`, `arkham/components/`, `views/Game.vue`에 넣은 규칙·프로토콜 버그픽스가 우리 `ux/`·`interpreter/` 경로에 누락될 수 있습니다.

---

## 3. 업스트림 동기화 절차

### Step 1. 동기화 브랜치에서 업스트림 머지

```bash
git fetch official
git checkout -b sync/official-YYYY-MM-DD main
git merge official/main
```

- `backend/`와 `frontend/src/arkham/ux/`는 충돌이 나지 않아야 정상입니다.
- 공유 파일(`.github/workflows/haskell.yml`, `frontend/src/arkham/cardImages.ts`, `frontend/src/arkham/types/*.ts` 등)에 충돌이 나면 충돌만 최소한으로 해결하고 머지 커밋을 완료합니다.
  - `.github/workflows/haskell.yml`: 업스트림 CI 스텝과 우리의 `Frontend protocol fixtures are current` 스텝을 둘 다 유지합니다.

### Step 2. 업스트림 변경 트리아지

머지 커밋 직후, 이번 머지로 들어온 프론트엔드·DB 변경을 확인합니다.

```bash
PREV=$(git merge-base HEAD^1 HEAD^2)

# 1) 게임보드 컴포넌트 및 Game.vue 변경 커밋 (ux/ 미러 대상 후보)
git log --oneline --stat "$PREV..HEAD^2" -- \
  frontend/src/arkham/components \
  frontend/src/arkham/views/Game.vue

# 2) 프로토콜 타입 / API / 디코더 변경
git log --oneline --stat "$PREV..HEAD^2" -- \
  frontend/src/arkham/types \
  frontend/src/arkham/api.ts \
  frontend/src/arkham/cardImages.ts

# 3) DB 마이그레이션 및 백엔드 의존성 변경
git diff --stat "$PREV..HEAD^2" -- migrations/ setup.sql backend/arkham-api/package.yaml
```

게임보드 커밋 목록을 하나씩 보며 세 가지로 분류합니다.

- **스킵**: 구 UI 전용 레이아웃·스타일 수정 (예: 구 모달 CSS 조정)
- **호환성 확인**: `types/`·`api.ts`·`locales/` 변경이 `interpreter/`와 `ux/`에서 그대로 동작하는지 확인
- **UX 미러 필요**: 게임 규칙·프로토콜·새 표시 요소 버그픽스 (예: 금기표 업데이트, stale answer 가드, 특수 존 카드/능력 표시, 확인 프롬프트 등)

### Step 3. 커밋/그룹별 UX 미러 커밋 작성

미러가 필요한 업스트림 변경을 주제별(또는 커밋별)로 `frontend/src/arkham/ux/` 및 `interpreter/`에 이식하고, **업스트림 커밋 해시를 제목에 명시**합니다.

```text
ux(mirror <short-sha>[, <short-sha>...]): <요약>

<업스트림 변경 내용과 우리 ux/에 어떻게 적용했는지 설명>
```

- 나중에 특정 업스트림 픽스의 반영 여부를 확인할 때:
  ```bash
  git log --grep="<short-sha>" --oneline
  ```
- 스킵한 커밋이 많다면 동기화 PR/커밋 설명에 스킵 사유를 한 줄씩 남겨 두면 재확인 비용이 줄어듭니다.

### Step 4. 검증 체크리스트

1. **Backend & 프로토콜 정합성**
   - `cd backend && stack build --fast --test --no-run-tests arkham-api` (`package.yaml` 변경 시 `hpack`으로 `arkham-api.cabal` 정합성 확인)
   - `cd backend && stack test --fast --ta '-m FrontendUx'`
   - 루트에서 `make ui-fixtures` 실행 후 `git diff frontend/tests/fixtures/protocol/samples.json` 확인
     - 새 `Question` / `UI` / `AbilityType` / `Target` 생성자가 추가됐다면 `samples.json`을 갱신하고 `frontend/src/arkham/interpreter/`의 exhaustive `switch`에 대응을 추가합니다.
   - `migrations/`·`setup.sql` 변경이 있으면 로컬/운영 DB 마이그레이션 적용 계획을 확인합니다.
2. **Frontend 타입·빌드·단위 테스트**
   - `cd frontend && npm run tc` (`vue-tsc`)
   - `cd frontend && npm run build` (`vite build`)
   - `cd frontend && npm test` (특히 `protocolFixtures.test.mjs`, `actionHubInterpreter.test.mjs`, `hudComponentsSmoke.test.mjs`)
   - 필요 시 `node harness/scripts/decoder-field-audit.mjs`로 백엔드가 새로 보내는 필드를 디코더가 누락하지 않는지 확인
3. **브라우저·시각 회귀 검증**
   - E2E 스위트 실행 (데스크톱 + 폰)
   - `harness/e2e/catalog.mjs`로 UI 카탈로그(`out/ui-catalog/index.html`) 확인

### Step 5. `main` 머지

검증이 끝난 `sync/official-YYYY-MM-DD` 브랜치를 `main`에 머지합니다.

---

## 4. 일상 개발 시 주의사항

- **게임보드 UI 작업은 `frontend/src/arkham/ux/`에서만 합니다.**
  `frontend/src/arkham/components/`와 `frontend/src/arkham/views/Game.vue`는 업스트림 원본으로 유지해야 다음 머지에서 충돌과 구 UI 오염을 막을 수 있습니다.
- **백엔드 커스텀 기능은 `backend/arkham-api/library/FrontendUx.hs`에 추가합니다.**
  업스트림 백엔드 파일에는 1~4줄짜리 호출 훅만 두고, 새 실행 파일/테스트 의존성을 `package.yaml`에 추가하지 않습니다(도구 CLI는 `arkham-api --ux-tool ...` 하위 커맨드 사용).

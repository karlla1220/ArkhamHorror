# 실화면 UX 검토 결과 (Claude Opus 5.5 + ego browser on KARLLA-PC-RYZEN)

> 원본 검토 스레드: [Arkham Horror UX 리디자인 실화면 검토 (ego browser)](t3-thread://v2/197f1fab-294b-4cb0-865c-00b2a4906213/mcp:18a494f6-f901-4de9-b35e-07a98fd794f4)
> 스크린샷 37장 위치 (KARLLA-PC-RYZEN): `C:/Users/karll/AppData/Local/Temp/claude/9ac975d99749dc93/4ae8908a-f8b7-4288-9b9f-cdacba04ec91/scratchpad/shots/`

## 1. 실화면에서 확인한 문제 (심각도 순)

### P0: 동작이 막히거나 잘못 동작함
1. **`SkillTestFocusModal` 클릭 차단**: `.scenario-cards`(`position: relative; z-index: -2`) 안에 마운트되어 모달의 `z-index: 1040`이 갇히고, 보드 `.location-cards-scroller`가 커밋 카드/좌석 전환/`ST`/최소화 버튼 클릭을 가로챔.
2. **능력 테스트 모달 주요 버튼 이탈**: `.st-footer`가 화면 우하단(게임 로그 채팅창 위)으로 튕겨 나감.
3. **자유 플레이(FastPlayerWindow)를 "손패 투입"으로 오분류**: 능력 테스트 전 `WindowChooseOne`의 `TargetLabel → InitiatePlayCardWithWindows`(예: 돋보기 자유 플레이)가 `SkillTestFocusModal`에서는 "손패에서 투입할 카드 선택"으로, 우측 도크에서는 "자유 격발"로 모순되게 표시됨.
4. **`ActionCommandDock`이 기존 조사자 영역 덮음**: 좌하단 고정 도크가 조사자 카드, 슬롯, 레거시 차례 마치기/격발 건너뛰기, 토큰, 위협 영역 적 카드를 덮음.

### P1: 중복·충돌·혼란
5. **건너뛰기 버튼 최대 4곳 중복** (우측 도크 / 모달 안 / 우하단 / Player.vue 레거시) + 명칭 불일치("트리거 건너뛰기" vs "격발 건너뛰기").
6. **페이즈 표시 중복 + 게임 로그 가림**: 레거시 `.phases` 컬럼과 신규 `I~IV` 레일이 중복되고, 우측 `fixed` 도크가 게임 로그 헤더·우측 본문을 가림.
7. **행동 도크가 비활성 단계에서도 잔존**: 신화 단계, 타 플레이어 피해 할당, 차례 진행자 선택 질문 중에도 이전 조사자 이름의 "차례 종료" 도크가 그대로 표시됨.
8. **모달 이중 겹침**: 능력 테스트 실패 후 `DamageSoakModal`이 열릴 때 끝난 `SkillTestFocusModal`이 뒤에 그대로 남아 겹침. (또한 레거시 `ChoiceModal`과의 억제 조건 불일치)
9. **폴백 칩 내부 태그 노출 & 상단 가림**: 신화 단계 조우 카드 드로우 시 `TargetPromptBar`에 `EncounterDeckTarget` 원문이 그대로 노출되며 상단 Act/Agenda 줄을 가림.
10. **`ActionPickerModal` 정보 부족 & `CardOverlay` 잔존**:
    - 선택지에 판정식(능력치 vs 난이도, 예상 피해), 비용, 현재 교전 대상("로랜드와 교전 중") 정보가 부족함.
    - 적 썸네일 클릭 직후 마우스가 썸네일 위에 남아 `CardOverlay`가 피커 패널을 덮음.
    - *(참고: 사용자 확정 정책에 따라 전투/협상 등은 후보 1개여도 확인 모달을 유지하되, 위 판정/비용/교전 정보 보강 및 오버레이 해제 적용)*
11. **`CharacterThreatCluster` 썸네일 크기 및 중복**: 30×36px로 너무 작고, 같은 적이 `Player.vue` 위협 영역에도 중복 그려짐(`data-id` 중복).

### P2: 추가 코드 감사 이슈
- **Space 체류 가드(#6073)**: 신규 건너뛰기 버튼에 누락. 피커가 열린 상태에서 Space 입력 시 뒤쪽 선택지 오동작 가능.
- **`useBoardHighlight` 연결 범위**: `Location`, `Enemy`, `Cluster`만 구독 중(자산/장소/조사자 등 전면 확대 + 질문 변경 시 이동 하이라이트 자동 초기화 필요).
- **`conservation` 실렌더 검증**: 현재는 버킷 장부 계산만 수행하며, `focusChoices`를 그리는 `GenericChoiceModal` 없이 레거시 `ChoiceModal`/`Question`에 의존 중.
- **i18n**: 신규 컴포넌트와 `choiceDisplay.ts`의 `isKo ? ... : ...` 하드코딩을 `t()` 로케일 키로 이관 필요.

---

## 2. 컴포넌트별 책임 경계표 (Ownership Map)

> 원칙: **해석기가 슬롯을 하나 배정하면 주(Primary) 렌더러는 정확히 하나. 보드 직접 클릭은 보조(Mirror)로만 유지하고 레거시의 자체 `choices` 필터링은 제거.**

| 선택지·영역 | 주 렌더러 (단일 책임) | 미러 (유지) | 제거·이관 대상 |
|---|---|---|---|
| EndTurn / 기본 행동(조사·이동·드로우·자원·전투·회피·교전) | `ActionCommandDock` | 보드 장소·적·덱·자원 클릭, 단축키 | `Investigator.vue` 차례 마치기 버튼, 행동 아이콘 |
| 카드·장소·시나리오 `ActionAbility` | `ActionCommandDock` → `ActionPickerModal` | 카드 위 `AbilitiesMenu`도 피커 연동으로 통일 | `AbilitiesMenu` 즉시 실행 |
| `Reaction` / `Forced` / `Fast` / `Objective` / `SkipTriggers` / 반응창 `Done` | `PhaseAndReactionDock` | 출처 카드 발광 (`useBoardHighlight` 전면 연결) | `Investigator.vue` 격발 건너뛰기, 모달·우하단 중복 버튼 |
| 단계 표시 | `PhaseAndReactionDock` 레일 | — | `Scenario.vue` `.phases` 컬럼 |
| 좌석 전환·대기 표시 | `PhaseAndReactionDock` 좌석 알약 | `PlayerTabs` 탭 클릭 | 중복 전환 UI 통합 |
| 능력 테스트 전체 | `SkillTestFocusModal` (`<Teleport to="body">`) | 손패 카드 클릭 커밋, `ChaosBag` | Fast 플레이는 "자유 격발" 섹션으로 분리, 죽은 `SkillTest.vue` 제거 |
| 피해/공포 할당 | `DamageSoakModal` (`<Teleport to="body">`) | 자산·조사자 토큰 클릭 | 해당 질문 시 `ChoiceModal` 완전 억제 |
| 보드 대상 `TargetLabel` | `TargetPromptBar` (인간 친화적 라벨) | 보드 하이라이트 클릭 | `Question.vue` `targetLabelHandledElsewhere` |
| `Label` / `CardLabel` / `Skill` / `ChaosToken` / `Portrait` / `Info` / `Done` | 신규 `GenericChoiceModal` | — | `ChoiceModal.vue`·`Question.vue` 범용 경로 (캠페인 전용만 유지) |
| 교전 중인 적 | `CharacterThreatCluster` (48px+ 확대, 호버 확장) | — | `Player.vue` 위협 영역의 적 카드(음모/약점 등 비적 전용으로) |
| 조사자 카드·스탯·슬롯 | Phase 3 `InvestigatorHudDock` (좌측 세로 컬럼 통합) | — | `Player.vue` 하단 거대 영역 |

---

## 3. 실행 순서 (Phase 3-0 ~ 3-3)

- **3-0 (P0 즉시 핫픽스)**:
  1. `SkillTestFocusModal` / `DamageSoakModal` `<Teleport to="body">` 이관 및 `.st-footer` 레이아웃 수정
  2. 해석기에서 `FastPlayerWindow` / `InitiatePlayCard*`를 커밋이 아닌 자유 격발로 정확히 분리
  3. 단일 포커스 모달 중재 (`activeFocusSurface`) + `DamageSoakModal` 활성 시 `SkillTestFocusModal`/`ChoiceModal` 겹침 방지
- **3-1 (중복 제거)**:
  4. `Scenario.vue` `.phases`, `Investigator.vue` 중복 차례종료/건너뛰기, 모달 내 중복 skip 버튼 정리 + Space 체류 가드 이식
  5. `ActionCommandDock` 표시 조건을 활성 조사자/액션 윈도우 중심으로 축소
  6. `CharacterThreatCluster` 48px+ 확대, 클릭 시 `CardOverlay` 억제, `Player.vue` 위협 영역 적 중복 제거
- **3-2 (레이아웃 재배치 — 겹침 완전 해소)**:
  7. 좌측 컬럼(`InvestigatorHudDock` + `ActionCommandDock`) 통합
  8. 우측 도크를 게임 로그 사이드바와 겹치지 않게 상단 고정/도킹 통합
  9. 상단 `ScenarioTopBar`(Act/Agenda 필) + 그 아래 `TargetPromptBar` 배치
- **3-3 (해석기 완결 & 정보 보강)**:
  10. `GenericChoiceModal`로 범용 선택지/폴백 통합 + 렌더 기반 conservation 검증
  11. `ActionPickerModal`에 판정식(능력치 vs 난이도, 피해), 비용, 교전 대상 표시 추가
  12. `EncounterDeckTarget` 등 내부 태그 인간 친화적 번역 및 `t()` i18n 이관


---

## 4. 2차 재검토 결과 (3-0 / 3-1 수정 후, ego browser)

> 테스트 게임: `/#/games/79c7f51d-a6d7-4bcb-bd75-ad0a92da599b` (2인 솔로 회합, 로랜드·데이지, 3라운드 신화 단계)
> 스크린샷 위치 (KARLLA-PC-RYZEN): `C:/Users/karll/AppData/Local/Temp/claude/9ac975d99749dc93/4ae8908a-f8b7-4288-9b9f-cdacba04ec91/scratchpad/shots/r01~r13.png`

### 발견된 블로커 및 추가 이슈 (→ 2차 핫픽스로 전부 반영)
1. **🔴 P0 블로커 — `SkillTestFocusModal` setup TDZ 크래시** (`ReferenceError: Cannot access 'abilities' before initialization`):
   - 원인: 렌더 등록 `watchEffect`가 422행의 `abilities` computed 선언보다 위에서 즉시 실행되어 TDZ 발생, Space 입력 시 Game 전체 패치 크래시로 연쇄.
   - 조치:
     - `SkillTestFocusModal.vue`의 `registerRenderedIndices` `watchEffect` 및 `onBeforeUnmount`를 `<script setup>` 최하단으로 이동(타 5개 신규 컴포넌트도 전수 점검).
     - `FocusSurfaceBoundary.vue` (`onErrorCaptured`) 신규 작성 및 `Scenario.vue`의 6개 HUD/모달 표면을 개별 경계로 감싸 한 표면 오류가 Game 전체를 깨지 않도록 격리.
     - `frontend/tests/hudComponentsSmoke.test.mjs` 추가(신규 7개 HUD/모달 컴포넌트 + `FocusSurfaceBoundary`를 `SkillTestFastWindow1`·`CommitCardsFromHandToSkillTestStep`·`ApplySkillTestResultsStep`·`DamageSoak`·`EnemyPhase` 등 6개 실상황 픽스처로 SSR 마운트/렌더 스모크 검증).
2. **`DamageSoakModal` 적 공격 출처 UUID 노출**:
   - 원인: `EnemyAttackSource` 등 적 공격 출처 해석 누락 및 `dbCards` 미로드 시 raw id 폴백.
   - 조치: `protocolEnvelope.ts`에 `EnemyAttack` 및 범용 UUID 엔티티 조회 폴백 추가, `choiceDisplay.ts`에서 `dbCards.getDbCard()` 사용, `DamageSoakModal.vue`에 `enemyAttackTargets` 보조 출처 폴백 추가.
3. **`TargetPromptBar` 상단 Act/Agenda 줄 가림 + 적 공격 순서 질문 문맥 제목 부재**:
   - 조치: `TargetPromptBar`를 `Scenario.vue`의 `.location-cards-container`(`position: relative`) 내부로 이동(`position: absolute; top: 10px`, `@pointerdown.stop @dblclick.stop`)하여 Act/Agenda 아래에 배치, `ChooseOneAtATime` 적 공격 순서 질문에 `"공격을 해결할 적을 순서대로 선택하세요"` 문맥 제목 추가.
4. **`ActionPickerModal` 전투·무기 판정식/탄약/교전 대상 정보 보강 (⑩)**:
   - 조치: `targetRef || sourceRef || spotlightEnemy` 기반으로 적 전투/회피/체력/피해·공포 및 조사자 스탯 비교(`힘 4 vs 2`), 자산 토큰(`탄약`/`충전`/`비밀`/`보급`), 교전 대상(`로랜드와 교전 중`), 카드 텍스트 폴백 표시.
5. **반응 스택 패널 레이어 점검**:
   - `.phase-reaction-dock` `z-index`를 `1045`로 조정하여 능력 테스트 모달(`1040`)의 `SkillTestFastWindow1` 동안에도 `.reaction-stack-panel`이 보드 우측 위에서 안전하게 클릭 가능하며 `#game-log-sidebar`를 가리지 않도록 보장.

### 2차 기준 처리 현황 요약
- **완료 (실화면 확인 완료)**: ⑤ 건너뛰기 중복 제거, ⑥ `.phases` 제거 및 로그 비침범, ⑦ 비활성 단계 도크 숨김, ⑧/A `DamageSoakModal` 단일 포커스 및 `ChoiceModal` 억제, ⑪ 교전 적 썸네일 53×63 확대 및 중복 제거.
- **2차 핫픽스 완료 (실화면 재검증 대기)**: P0 TDZ 크래시 해결 + 에러 경계 + 마운트 스모크 테스트, ①②③ (`SkillTestFocusModal` Teleport/footer/Fast 플레이 분리), ⑨ `TargetPromptBar` Act/Agenda 비침범 + 적 공격 순서 문맥 제목, ⑩ `ActionPickerModal` 판정식·탄약·교전 정보, 피해 할당 적 출처 이름, 반응 스택 펼침 동작.
- **남은 작업 (Phase 3-2 / 3-3)**: ④ 좌측 `InvestigatorHudDock + ActionCommandDock` 세로 컬럼 통합(`Player.vue` 겹침 완전 해소), 상단 `ScenarioTopBar`, 하단 `HandFan`, `GenericChoiceModal` 및 `t()` i18n 이관.


---

## 5. 3차 재검증 결과 및 Phase 3-2A 반영 (좌측 HUD 컬럼 통합 + P2 2건)

> 3차 실화면 재검증(KARLLA-PC-RYZEN `t01~t13.png`): P0 TDZ 크래시, ①②③ 능력 테스트 모달, 반응 스택 위치, ⑨ TargetPromptBar, 적 공격 순서 제목, ⑩ 전투 피커, 피해 할당 출처, ⑦ 도크 숨김 **전원 통과** (`Runtime.exceptionThrown` 0건).

### Phase 3-2A 반영 내역
1. **④ 좌측 HUD 컬럼 통합 (`InvestigatorHudDock.vue` + 인플로우 `ActionCommandDock.vue`)**:
   - `Scenario.vue` 데스크톱(`!isMobile`)에 264px 인플로우 `.left-hud-column` 신설: 상단에 `InvestigatorHudDock.vue`(멀티 좌석 전환, 초상화/변신 폼/4대 능력치 드리프트/체력·정신력·자원·단서/행동 핍/장비 슬롯 미니 그리드/덱·버림·결속·아래 카드 뷰어/디버그 도구), 하단에 `ActionCommandDock.vue(:docked="true")`를 인플로우 배치하여 보드·플레이어 영역과 **겹침 0건** 달성.
   - `Player.vue` 데스크톱에서 중복 `<Investigator>` 패널과 `.slot` 빈 슬롯 플레이스홀더를 정리(모바일 폴백만 유지)하고, 기존 `Draw`, `HandCard`, `Asset`, `Event`, `Skill`, `Treachery`, `DreamZone`, `TarotCard`, `ScarletKey`, `Hidden`, `ChoiceModal`, `Debug`는 그대로 유지.
2. **3차 P2-1 (좌석 전환 버튼 무반응)**:
   - `SkillTestFocusModal.vue`의 `supportSwitchSeats`가 실제로 `game.question`에 선택지가 있는 동료 좌석만 노출하도록 제한.
   - `PlayerTabs.vue`에 `props.playerId` 및 `selectedSeatPlayerId` 양방향 동기화 watcher 추가하여 외부 좌석 전환 시 탭이 함께 전환되고 자동 라우팅에 의해 되돌려지지 않도록 수정.
3. **3차 P2-2 (커밋된 카드 이중 표시)**:
   - `SkillTestFocusModal.vue`에서 이미 `skillTest.committedCards`에 들어간 카드(또는 `SkillTestUncommitCard`)를 손패 커밋 목록에서 제외하고, 투입 예정 영역 아래에 명시적 `"✕ 투입 취소: <카드명>"` 버튼 행(`st-uncommit-row`)으로 분리.


---

## 6. 4차 실화면 검증 결과 및 후속 보강 (P1·P2·P3 6건)

> 4차 실화면 검증(KARLLA-PC-RYZEN `u01~u11.png`): ④ 좌측 HUD 컬럼 비겹침(0건), HUD↔PlayerTabs 좌석 동기화, 무반응 좌석 버튼 제거, 커밋 취소 UI, 도크 표시 조건, 슬롯 미니 그리드 탄약 실시간 갱신 **전원 통과** (`Runtime.exceptionThrown` 0건).

### 4차 지적 반영 내역
1. **[P1/P2] 무기 공격 대상 선택(`ChooseOne[FightLabel×N]`, `inAction`) 문맥 프롬프트 전환**:
   - `interpretGameChoices.ts`: `!isPlayerWindow && (game.inAction || !hasEndTurnButton)` 상태의 `FightLabel`/`EvadeLabel`/`EngageLabel`을 `actionDock`이 아니라 `targetPrompt`(`isBasic: false`, `sourceRef` 보존)로 분류.
   - `TargetPromptBar.vue`: `"{무기명} — 공격할 대상을 선택하세요"` 문맥 제목 및 각 적 칩에 `전투 N · 체력 X/Y` 스탯 배지 표시. 대상 선택 중 `ActionCommandDock`은 자동 숨김.
2. **[P1/P3] `ActionPickerModal` 무기 보정 표기 및 카드 텍스트 아이콘 렌더**:
   - `ActionPickerModal.vue`: 비기본 자산 전투/회피 선택지에 `기본 힘 N (+카드 효과) vs 전투 M` 표기 적용(비무장 기본 공격에만 `기본 피해 1` 유지), 카드 텍스트 폴백을 `formatContent()`로 변환해 `[action]`/`[combat]` 등이 아이콘으로 렌더되도록 수정.
3. **[P2] 장비 슬롯 그리드 중복 클릭 정리**:
   - `InvestigatorHudDock.vue` 장비 슬롯 미니 그리드를 상태 미러(`<div>` + 호버 `CardOverlay`·`useBoardHighlight` + 사용 가능 점 배지)로 정리해 하단 `Player.vue` 카드와의 중복 클릭 충돌 제거.
4. **[P3] 좌측 컬럼 공간 활용 — "교전 · 위협 현황" 미니 스트립 추가**:
   - `InvestigatorHudDock.vue` 하단에 교전 중인 적(전투/체력/회피/피해·공포, 클릭 시 `openEnemyPicker`, 호버 시 보드 발광)과 위협 영역 음모 목록을 표시해 좌측 컬럼 빈 공간을 전술 정보로 채움.
5. **[P3] 탈락 조사자 배지**:
   - `defeated`(`쓰러짐`)/`resigned`(`후퇴`)/`eliminated`(`탈락`) 조사자를 좌석 알약과 조사자 헤더 양쪽에 배지로 명시하고 초상화를 그레이스케일 처리.


---

## 7. 5차 실화면 검증 결과 및 최종 P3 폴리싱

> 5차 실화면 검증(KARLLA-PC-RYZEN `v01~v06.png`): 교전·위협 현황 스트립, 쓰러짐 배지, 피커 아이콘·보정 표기, `.38` 대상 선택 프롬프트, 장비 슬롯 미러 **5개 항목 전원 통과** (`Runtime.exceptionThrown` 0건).

### 최종 P3 폴리싱 반영
1. **장비 슬롯 & 위협 카드 호버 `CardOverlay` 수정**: `InvestigatorHudDock.vue`에서 `data-image-id`에 URL(`cardImage`) 대신 아트 ID(`cardArt`)를 전달하고 조사자 카드에는 `data-image`를 사용하여 호버 시 풀 카드 오버레이가 즉시 표시되도록 수정.
2. **무기 대상 선택 출처 기억**: `useActionHub`에 `lastActionSourceRef` / `rememberActionSource`를 추가해 `ActionPickerModal`에서 `.38 특제 권총` 등을 실행한 직후 `FightLabel`에 `QuestionWithSource`가 없어도 `TargetPromptBar`가 `"로랜드의 38구경 특제 권총 — 공격할 대상을 선택하세요"`로 출처 무기명을 유지하도록 보강(`!game.inAction` 시 자동 초기화).
3. **미지정 무기 행 전투력 범위 표기**: `ActionPickerModal`에서 아직 대상이 정해지지 않은 무기 행은 단일 적 기준 대신 `기본 힘 4 (+카드 효과) vs 대상 전투 2~3` 범위로 표기하고 단일 적 교전 문구를 제외.
4. **위협 스트립 공격력 라벨 명확화**: `(1/1)` 대신 `공격 ♥1 🧠1`로 표기.
5. **하단 `PlayerTabs` 탈락 배지**: `inactiveInvestigators` 탭에도 `쓰러짐` / `후퇴` / `탈락` 배지 추가.

---

## 8. i18n 용어 통일 및 Phase 3-2B (`ScenarioTopBar.vue` 상단 바 압축)

### i18n 이관 및 기존 한국어 용어 통일
- `frontend/src/locales/{en,ko}/gameBoard/hud.json` 신설 및 `gameBoard.ts` 등록.
- 신규 9개 HUD·모달 컴포넌트 및 `choiceDisplay.ts`에서 `isKo ? ... : ...` 하드코딩을 전면 제거하고 기존 공식 로케일 키(`Explore`→`탐사`, `investigator.endTurn`→`차례 마치기`, `investigator.skipTriggers`→`격발 건너뛰기`, `Objective`→`주요목적`, `Fast`→`신속`, `Blank`→`백지화`, `gameUi.agenda`/`act`/`encounterDeck`, `token.*`, `slot.*`, `label.skill.*`)를 재사용하도록 통일.

### Phase 3-2B: 상단 시나리오 바 (`ScenarioTopBar.vue` + 접이식 카드 선반)
- `ScenarioTopBar.vue` 신설 및 `Scenario.vue` 데스크톱(`!isMobile`) 상단에 연결:
  - 좌측: 시나리오 참조 카드 썸네일(`data-image` + `data-sideways="false"` `CardOverlay`), 현지화 시나리오명, 총 파멸/총 단서/혼돈 주머니 특수 토큰(축복·저주·서리·피) 칩.
  - 중앙: 주요사건(`Agenda`) 압축 필(단계·스택 `N/M`·파멸 진행 바·임계치 증감 색상·부착 음모/아래 카드/추가 토큰 배지·`ModifierPip`·`data-image-id` + `data-sideways="true"` `CardOverlay`·실행 가능 시 클릭) 및 주요목적(`Act`) 압축 필(단계·스택 `N/M`·진행 가능 황금 글로우·단서/자원/균열/열쇠/음모/아래 카드 배지·`ModifierPip`·`CardOverlay`).
  - 우측: 조우 덱(실행 가능 시 발광·클릭), 조우 버림 더미(`CardRow` 뷰어), 승점 더미(`CardRow` 뷰어), 시나리오 카드 선반 토글(`시나리오 카드 ▾` / `카드 접기 ▴`).
- `Scenario.vue` 데스크톱에서 기존 `.scenario-cards`를 기본 접힘(`v-show="isMobile || scenarioShelfOpen || scenarioShelfAutoOpen"`)으로 전환해 맵 영역 세로 공간을 약 130px 추가 확보하고, 시나리오 전용 기믹(`CthulhuBoard`, `ScenarioDeck`, `TarotCard`, `InTheShadows`, `Hollowed`, `ScenarioGuide` 커스텀 카운터/능력, 부착 음모, 다중 선택지, 버림/승점 대상 선택, 디버그/셋업 등) 활성 시 자동 확장되도록 안전장치 연결.
- 데스크톱에서 중복 `#totals` 숨김(모바일 및 홈브류 커스텀 토큰 존재 시만 유지).
- 테스트·빌드 확인: `actionHubInterpreter.test.mjs` + `hudComponentsSmoke.test.mjs` **23/23 통과**, `npm run tc` **0 에러**, `npx vite build` **성공**.

---

## 9. 6차·7차 최종 실화면 검증 결과 (전원 통과, 미해결 항목 0건)

> 6차 검증(`w01~w06.png`)에서 발견된 3건 수정 → 7차 최종 검증(`x01~x04.png`, 4~5라운드 전 페이즈 진행) **전원 통과**, CDP `Runtime.exceptionThrown` **0건**.

- **6차 지적 → 7차 통과**:
  1. **P1 `{combat}` 원문 노출 수정**: `messages.ts`의 `escapeIconPlaceholders()`가 `{combat}`/`{agility}`/`{intellect}`를 아이콘 토큰으로 이스케이프하던 충돌을 해결하기 위해 `hud.json`(ko/en) 및 `ActionPickerModal.vue`의 매개변수를 `{skillValue}`로 변경. 스모크 테스트에서 프로덕션 `escapeIconPlaceholders` + 전 키 아이콘 충돌 검사를 강제하여 재발 차단. → 7차 실측: `"힘 4 vs 전투 2 · 기본 피해 1"`, `"기본 힘 4 (+카드 효과) vs 대상 전투 2"`, `{…}` 잔존 0건.
  2. **무기 대상 선택 제목 출처 유지**: `TargetPromptBar.vue` 및 `useActionHub.ts`의 조건을 `game.inAction` 대신 `hub.windowKind !== 'action'` 기준으로 전환하고 `Scenario.vue`의 `choose`에서도 출처를 기억하도록 보강. → 7차 실측: `.38` 클릭 후 `ChooseOne[FightLabel]`에서 `"로랜드의 38구경 특제 권총 — 공격할 대상을 선택하세요"` 정상 표시.
  3. **P3 조우 버림 창 제목**: `hud.scenarioBar.encounterDiscardPile` (`"조우 버림 더미"`) 적용. → 7차 실측 통과.
- **최종 자동 검증**: `node --test tests/actionHubInterpreter.test.mjs tests/hudComponentsSmoke.test.mjs` **25/25 통과**, `npm run tc` **0 에러**, `npx vite build` **성공**.

---

## 10. 8차·9차 실화면 검증 결과 (`GenericChoiceModal` + 상시 혼돈 토큰 참조)

> 8차 검증(`y01~y05.png`) → P1 `label.skill.*` 키 누출 및 P3 2건 수정 → 9차 검증(`z01~z03.png`) **전원 통과**, CDP `Runtime.exceptionThrown` **0건**.

- **구현 완료**:
  - `GenericChoiceModal.vue` 신설 및 `isGenericChoiceModalQuestion` / `isTargetPromptHandledByHud` 단일 판별자로 `ChoiceModal.vue`·`TargetPromptBar.vue`와 완전 상호배타 연결.
  - `chaosTokenReference.ts` (`buildScenarioSymbolTokenReference`, `parseScenarioReferenceLines`) 신설: `ScenarioTopBar` 상시 심볼 칩 + 호버 효과 툴팁, `ChaosBagWindow` 전체 시나리오 토큰 효과 목록, `SkillTestFocusModal` 투입 단계 사전 심볼 효과 표시 + 공개 토큰 강조 + 테스트 중 총 개수 유지.
  - `SkillTestFocusModal.vue`·`InvestigatorHudDock.vue`·`GenericChoiceModal.vue`의 능력치 키를 기존 공식 `log.icon.{willpower|intellect|combat|agility}`로 통일, `hudComponentsSmoke.test.mjs` 전 테스트에 미번역 점(`.`) 키 누출 차단 가드 추가.
  - 비주얼 개선 피드백은 `docs/ui-reference/VISUAL_POLISH_BACKLOG.md`에 정리하여 로직 완료 후 일괄 반영 예정.
- **최종 자동 검증**: `node --test tests/actionHubInterpreter.test.mjs tests/hudComponentsSmoke.test.mjs` **29/29 통과**, `npm run tc` **0 에러**, `npx vite build` **성공**.

---

## 11. 10차·11차 실화면 검증 결과 (하단 플레이어 영역 + `GenericChoiceModal` 실상황 + 비차단 멀리건)

> 10차 검증(`aa01~ab05.png`) → P2 멀리건 비차단 전환 및 `GenericChoiceModal` 제목 승격 → 11차 검증(`ac01~ac05.png`) **전원 통과**, CDP `Runtime.exceptionThrown` **0건**.

- **하단 플레이어 영역 (`Player.vue` + `HandCard.vue`)**:
  - 데스크톱에서 중앙 손패(`.hand-area`) + 우하단 덱/버림 더미(`.investigator-and-deck`) 배치 검증 완료(겹침·잘림 0건).
  - `HandCard.vue` `useBoardHighlight` 양방향 연동(피커 호버 ↔ 하단 손패 금색 발광·부상) 및 `Player.vue` 실시간 손패 렌더 등록(`playerHand:<id>`) 완료.
- **`GenericChoiceModal` & 비차단 멀리건**:
  - 대표 조사자(`PortraitLabel`)·차례 진행자(`PortraitLabel`) 모달에서 단문 질문 라벨을 `h2.gc-title`로 자동 승격하고 본문 중복 제거.
  - `READ`·멀리건 등 특수 흐름과 레거시 `ChoiceModal` 간 이중 노출 0건.
  - 멀리건(`doneWithMulligan` + 손패 `TargetLabel`)을 백드롭 없는 `TargetPromptBar`로 전환해 하단 큰 손패를 가리지 않고 직접 클릭·호버 가능.
  - 11차 P2(셋업 중 버림 더미 카드가 멀리건 배지에 합산되던 문제)는 `mulliganBaseline` 초기 대상 수 대비 차분 계산으로 즉시 수정 완료.
- **최종 자동 검증**: `node --test tests/actionHubInterpreter.test.mjs tests/hudComponentsSmoke.test.mjs` **30/30 통과**, `npm run tc` **0 에러**, `npx vite build` **성공**.

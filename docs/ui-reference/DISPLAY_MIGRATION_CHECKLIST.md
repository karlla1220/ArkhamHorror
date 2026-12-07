# Phase 3-2 표시 정보 이관 체크리스트 (Display-Info Migration Checklist)

> 기준 스레드: [레거시 UI 이관과 재구축 기준](t3-thread://v2/197f1fab-294b-4cb0-865c-00b2a4906213/061b9b03-74e5-4998-b01c-a64d753eaaaf)
> 원칙: 선택지(클릭 경로)는 해석기 + 렌더 등록 검증으로 레거시 즉시 제거하고, **표시 정보(상태 렌더링)**는 아래 체크리스트의 모든 필드를 새 영역에 빠짐없이 구현한 뒤 해당 레거시 영역을 삭제한다. 시나리오 전용 기믹(`CthulhuBoard`, `ConcealedCard`, `DreamZone`, `ScenarioDeck`, `VictoryDisplay`, `Debug`)은 재사용한다.

---

## 영역 1: 상단 시나리오 바 (`ScenarioTopBar.vue` ← `Act.vue` + `Agenda.vue`)

### Agenda 표시 필드 (`game.agendas`)
- [x] `agenda.id`, `agenda.sequence.step`, `agenda.sequence.side`, `agenda.flipped`
- [x] 파멸 카운터: `agenda.doom` (및 `game.totalDoom`) / `agenda.modifiedDoomThreshold` (vs `printedDoomThreshold`)
- [x] `agenda.tokens` (`TokenType.Doom`, `Eclipse`, `Ward`, 기타 특수 토큰)
- [x] `agenda.treacheries` (부착된 음모 카드 배지 + 활성 시 시나리오 카드 선반 자동 확장)
- [x] `cardsUnderAgenda` / `cardsNextToAgenda` (아래·옆 카드 개수 배지 + 활성 시 선반 자동 확장)
- [x] `scenario.agendaStack` / `completedAgendaStack` (남은/완료 주요 사건 단계 카운터 `N/M`)
- [x] `agenda.modifiers` (`ModifierPip` / `data-modifiers` / `data-stats` 오버레이 지원)
- [x] 호버 시 풀 카드 `CardOverlay` 지원 (`data-image-id` + `data-sideways="true"`)

### Act 표시 필드 (`game.acts`)
- [x] `act.id`, `act.sequence.number`, `act.sequence.side`
- [x] 단서/자원/특수 토큰: `act.tokens.Clue`, `act.tokens.Resource`, `act.breaches`
- [x] `act.keys` (부착 열쇠 카운트 + 활성 시 선반 자동 확장)
- [x] `act.treacheries`, `cardsUnderAct` + `act.cardsUnderneath`, `cardsNextToAct` (배지 + 활성 시 선반 자동 확장)
- [x] `act.advanceCost != null` 진행 가능 표시 (황금 글로우)
- [x] `scenario.actStack` / `completedActStack` (단계 카운터 `N/M`)
- [x] `act.modifiers` (`ModifierPip` / `data-modifiers`)

### 그대로 재사용할 시나리오 전용 기믹 (선반 토글 + 자동 확장 안전장치)
- `ScenarioDeck`, `VictoryDisplay`, `EncounterDeck`, `EncounterDiscard`, `CthulhuBoard`, `TarotCard`, `InTheShadows`, `Hollowed`, `ScenarioDebug`, `ScenarioGuide` (데스크톱 기본 접힘 → 위 기믹/다중 선택지/디버그/셋업 발생 시 `scenarioShelfAutoOpen`으로 자동 확장)

---

## 영역 2: 좌측 조사자 HUD 컬럼 (`InvestigatorHudDock.vue` + `ActionCommandDock.vue` ← `Investigator.vue` + `Player.vue` 좌측/하단)

### Investigator 표시 필드 (`game.investigators[id]`)
- [x] `investigator.name.title` (현지화), `investigator.class` (롤라 헤이즈 `c03006` / 병렬 변형 `meta` 클래스 처리)
- [x] 변신 폼 아트 처리: `form.tag` (`RegularForm` / `YithianForm` / `HomunculusForm` / `ShatteredForm` / `TransfiguredForm`), `mutated`, `endedTurn`
- [x] 체력/정신력: `tokens.Damage` + `assignedHealthDamage` / `health`, `tokens.Horror` + `assignedSanityDamage` / `sanity`
- [x] 자원/단서: `tokens.Resource`, `tokens.Clue`, `cannotDiscoverClues` / `cannotSpendClues` 제약 배지
- [x] 4대 능력치 + 드리프트 표시: `modifiedWillpower ?? willpower`, `modifiedIntellect ?? intellect`, `modifiedCombat ?? combat`, `modifiedAgility ?? agility` (기본값 대비 증감 컬러)
- [x] 행동 아이콘: `remainingActions`, `blockedActions`, `additionalActions` (`EffectAction` 등), `isTakingImmediateAction` (`no-free-abilities`)
- [x] 특수 상태 배지: `isBlanked`, `sealedChaosTokens`, `modifiers` (`ModifierPip`), `PendingDamageTokens`, `devoured`, `cardsUnderneath`, `bonded`
- [x] 멀티핸드/멀티플레이 좌석 전환: `game.playerOrder`, `game.leadInvestigatorId`, `game.activeInvestigatorId`, `eliminated`

### 장비 슬롯 미니 그리드 (`investigator.assets` → `game.assets[id]`)
- [x] 표준 슬롯: `investigator.slots` 기반 Hand×2, Arcane×2, Accessory×1, Body×1, Ally×1, Tarot×1 (추가 슬롯 자동 반영) + 비슬롯/영구 자산 카운트
- [x] 각 자산 썸네일 배지: `tokens` (Ammo / Charge / Secret / Supply / Resource 등), `exhausted`, `Damage / modifiedHealth`, `Horror / modifiedSanity`
- [x] 호버 시 풀 카드 `CardOverlay` + `useBoardHighlight`, 클릭 시 자산 능력/피커 연동
- [x] `pendingAssets` (슬롯 초과로 교체 대기 중인 자산 강조)
- [x] 기존 `DreamZone`, `TarotCard`, `ScarletKey`, `Treachery`(위협 영역 비적 카드), `Event`, `Skill`, `Debug` 도구 그대로 유지

---

## 영역 3: 우측 도크 (`PhaseAndReactionDock.vue` — 완료 상태)
- [x] 레거시 `.phases` 컬럼 삭제 및 인플로우 우측 레일로 교체 (`#game-log-sidebar` 비겹침)
- [x] `Investigator.vue` 중복 `EndTurn` / `SkipTriggers` 제거, `skipAllTriggers` 통합
- [x] `SkillTestFocusModal` / `DamageSoakModal` `<Teleport to="body">` 분리 및 단일 `activeFocusSurface` 중재
- [x] `CharacterThreatCluster` 48×58px 확대 및 `Player.vue` 일반 교전 적 중복 제거 (부착물 있는 적만 예외 유지)

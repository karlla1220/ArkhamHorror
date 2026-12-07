# Frontend UI/UX Redesign Plan — Backend Protocol Interpreter + Digital Edition UX

> 레퍼런스 자료: [`docs/ui-reference/README.md`](./README.md) (Steam 상점 페이지 스크린샷/클립 및 공식 트레일러 프레임)
> 작업 브랜치: `frontend-ux-redesign` (단일 새 UX로 직접 전환, Classic 토글 없음)

---

## 1. 핵심 설계 철학: 프론트엔드는 백엔드 프로토콜의 "완전한 해석기(Total Interpreter)"

### 기존 프론트엔드가 근본적으로 겪던 문제
현재 백엔드(Haskell 게임 엔진)는 게임의 모든 합법적 선택지를 `Game` 상태와 `game.question[playerId]` (`Question` + `choices: Message[]`)라는 구조화된 대수적 데이터 타입(ADT)으로 내려줍니다.

그러나 기존 프론트엔드는 이 프로토콜을 **하나의 해석기**로 다루지 않고, 15개 이상의 컴포넌트(`Location.vue`, `Enemy.vue`, `Asset.vue`, `Investigator.vue`, `HandCard.vue`, `Act.vue`, `Agenda.vue`, `PlayerTabs.vue`, `Question.vue` 등)가 각자 `choices` 배열에서 자기 것만 골라 먹는 **파편화된 보물찾기 구조**였습니다.

그 결과:
1. `Question.vue`가 `targetLabelHandledElsewhere`라는 취약한 제외 목록으로 "다른 컴포넌트가 어딘가에서 렌더링했겠지"라고 가정해 선택지를 숨김 → 실제 카드가 다른 탭에 있거나(`#6085`), 플레이에서 떠났거나(`#5743`), 화면 밖에 있거나(`#5626`, `#6004`), 접혀 있을 때(`Player.vue`의 `JSON.stringify(choices).includes(entity.id)` 우회) 선택지가 사라지거나 클릭 불가 버그가 반복됨.
2. 사용자 입장에서는 **지금 무엇을 할 수 있는지, 반응 격발이 어디에 떴는지, 동료에게 붙은 적을 어떻게 교전하는지** 화면 구석구석을 뒤져야 함.

### 새 아키텍처의 제1 불변식: 선택지 보존 법칙 (Choice Conservation Law)
> **`game.question[playerId]`의 모든 선택지 인덱스 `0 .. N-1`은 단 하나도 누락되거나 암묵적으로 숨겨지지 않고, 반드시 해석기를 거쳐 하나 이상의 가시적 UI 슬롯에 배정되어야 한다.**

- 모든 `QuestionType`(30종), `MessageType`(32종), `AbilityType`(14종), `Target` 변형에 대해 **완전(Exhaustive) 분류 함수**를 둡니다.
- **미분류/신규/홈브류/예외 선택지**는 숨기지 않고 자동으로 **폴백 슬롯(Fallback Choice Surface)**으로 올려 100% 클릭 가능하게 보장합니다.
- 보드 위 카드 클릭(직접 인터랙션)은 **파워유저용 단축 경로(Mirror)**로 유지하되, **유일한 접근 경로가 되지 않도록** 액션 도크·반응 스택·포커스 프롬프트에 항상 명시적 UI를 제공합니다.
- 해석기 코어는 Vue/DOM과 분리된 **순수 TypeScript 모듈**로 작성하여 단위 테스트로 모든 프로토콜 케이스와 선택지 보존 법칙(`interpretedIndices.size === rawChoices.length`)을 자동 검증합니다.

---

## 2. 3계층 해석기 아키텍처 (Protocol → ViewModel → View)

```text
[Haskell Backend Payload]
  game: Game (phase, phaseStep, skillTest, locations, enemies, investigators, assets, ...)
  game.question: Record<PlayerId, Question>
        │
        ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ Layer 1: Protocol Unwrapper & Context Resolver (`protocolEnvelope.ts`)    │
│ - QuestionLabel / PayCostQuestion / QuestionWithSource 래퍼 언래핑         │
│ - 트리거 문맥 추출: source 카드, AbilityLabel.windows[0].windowType.tag,   │
│   phaseStep, activeCard, skillTest 스텝                                   │
│ - 솔로/멀티핸드 시 모든 좌석(game.question)의 대기 질문 통합 수집          │
└───────────────────────────────────────────────────────────────────────────┘
        │
        ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ Layer 2: Total Exhaustive Interpreter (`interpretGameChoices.ts`)         │
│ - 0..N-1 모든 선택지를 의미 단위 + 가시 슬롯으로 완전 분류                 │
│ - 불변식 검증: 누락 인덱스 0개 (미분류는 자동으로 Fallback 슬롯 배정)       │
│ - 양방향 엔티티 링크: 각 항목에 sourceEntityId / targetEntityId / cardCode │
└───────────────────────────────────────────────────────────────────────────┘
        │  GameHudViewModel (순수 데이터)
        ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ Layer 3: Digital Edition Presentation Views (Dumb Vue Components)         │
│ - ActionCommandDock (좌하단)       - PhaseAndReactionDock (우측)           │
│ - CenterFocusStage (중앙 모달)     - CharacterThreatCluster (장소 위 적)   │
│ - InvestigatorHudDock (좌측)       - ScenarioTopBar (상단 Act/Agenda)      │
│ - HandFan + ThreatMiniStrip (하단) - Board Direct Click (보조 단축키)      │
└───────────────────────────────────────────────────────────────────────────┘
```

### Layer 2 완전 매핑 테이블 (백엔드 ADT → UI 슬롯)

#### A. `Question` 최상위 형태 해석
| Backend `Question.tag` | 해석 결과 (`FocusMode` / UI 동작) |
|---|---|
| `QuestionLabel` / `PayCostQuestion` / `QuestionWithSource` | 래퍼 해제 후 `promptTitle`, `promptCost`, `promptSource`, `promptCards` 메타데이터로 누적하고 내부 `question` 재귀 해석 |
| `PlayerWindowChooseOne` (`isPlayerWindow: true`) | **자유 행동/패스트 윈도우** → 좌하단 `ActionCommandDock` + 우측 `ReactionStack`(패스트/목적) + 하단 `HandFan` 발광 |
| `WindowChooseOne` (`isWindow: true`) | **반응/강제/타이밍 윈도우** → 우측 `ReactionStack` 최우선 포커스 (원인 윈도우 `windowType.tag` 표시 + `SkipTriggers`) |
| `ChooseOne` / `ChooseOneFromEach` | 선택지 구성에 따라 자동 분기: ① 스킬 테스트 중 → `SkillTestFocusStage`, ② 피해/공포 할당 전용(`ComponentLabel` Damage/Horror) → `DamageSoakModal`, ③ 타겟팅 전용(`TargetLabel` 집합) → `TargetPromptBanner` + 보드 하이라이트 + 타겟 칩 리스트, ④ 그 외 → `CenterFocusChoiceModal` |
| `ChooseN` / `ChooseUpToN` / `ChooseSome` / `ChooseSome1` / `ChooseOneAtATime` / `ChooseOneAtATimeWithAuto` | 선택 카운트 배지("N개 선택", "최대 N개", "순서대로 해결")를 포함한 `CenterFocusChoiceModal` 또는 `TargetPromptBanner` |
| `ChoosePaymentAmounts` / `ChooseAmounts` / `ChooseExchangeAmounts` | `CenterFocusStage` 내 전용 수량 선택 UI (기존 `ExchangeTokens` / 수량 폼 이관) |
| `Read` / `ChooseOneWizard` | 좌측 관련 카드(`readCards`) + 우측 양피지 스토리 텍스트 + `Continue`/선택지 (`CardRevealFocusModal`) |
| `DropDown` / `PickSupplies` / `PickDestiny` / `ChooseFromCollection` / `ChooseDeck` / `ChooseUpgradeDeck` / `PickScenarioSettings` / `PickCampaignSettings` / `PickCampaignSpecific` / `PickScenarioSpecific` / `ContinueCampaign` | 전용 뷰/모달로 1:1 위임 (기존 캠페인 전용 컴포넌트 100% 보존) |
| **알 수 없는 신규 `Question`** | `FallbackModal`로 원본 정보/선택지 노출 (차단 불가) |

#### B. `Message` (선택지 32종) 완전 분류 규칙
| Backend `Message.tag` | 분류 슬롯 & 표현 방식 |
|---|---|
| `EndTurnButton` | `ActionDock.endTurn` (좌하단 최하단 `턴 종료` 버튼) |
| `SkipTriggersButton` | `ReactionStack.skipChoice` (우측 스택 하단 고정 `건너뛰기 / 계속` 버튼) |
| `StartSkillTestButton` / `SkillTestApplyResultsButton` | `SkillTestFocusStage` 메인 버튼 (`혼돈 토큰 뽑기` / `결과 적용`) |
| `FightLabel` / `FightLabelWithSkill` | `ActionDock.fight` (대상 적 ID 연결, 복수 수단/적일 때 `ActionPickerModal`) + 보드 위 적 썸네일 직접 클릭 |
| `EvadeLabel` / `EvadeLabelWithSkill` | `ActionDock.evade` + 보드 위 적 썸네일 직접 클릭 |
| `EngageLabel` | `ActionDock.engage` (강조 버튼, 대상 적이 누구에게 교전 중인지 표시) + 보드 위 캐릭터 옆 적 썸네일 직접 클릭 |
| `ComponentLabel` / `AuxiliaryComponentLabel` | ① `InvestigatorDeckComponent` → `ActionDock.draw`, ② `InvestigatorComponent(ResourceToken)` → `ActionDock.resource`, ③ `DamageToken`/`HorrorToken` → `DamageSoakModal`, ④ 그 외 토큰 → `ActionDock.otherActions` 또는 `CenterFocusChoiceModal` |
| `AbilityLabel` (`ActionAbility`) | `actionsToList(actions)` 검사: `Investigate`/`Move`/`Fight`/`Evade`/`Engage`/`Parley`/`Draw`/`Resource`/`Play`/`Explore`/`Resign` 각각 `ActionDock` 해당 카테고리에 통합. 복수 액션(예: Fight+Move)은 주 카테고리에 넣되 태그 표시. 시나리오/홈브류/일반 `Activate`는 `ActionDock.cardAbilities`에 카드 썸네일+설명 버튼으로 배치. |
| `AbilityLabel` (`ForcedAbility` / `ForcedAbilityWithCost` / `SilentForcedAbility` / `Haunted` / `CustomKeywordAbility`) | `ReactionStack.forced` (우측 스택 최상단 강조, 카드가 플레이를 떠난 ghost 능력도 `cardCode`로 정상 표시) |
| `AbilityLabel` (`ReactionAbility` / `CustomizationReaction` / `ConstantReaction`) | `ReactionStack.reactions` (우측 스택에 카드 썸네일 + `windows[0].windowType.tag` 문맥 + 비용 + 설명) |
| `AbilityLabel` (`FastAbility`) | `ReactionStack.fasts` (우측 스택 패스트 영역 + 좌측 자산 슬롯 하이라이트) |
| `AbilityLabel` (`Objective`) | `ReactionStack.objectives` + 상단 Act/Agenda 필 황금색 글로우 |
| `AbilityLabel` (`ServitorAbility` / `AbilityEffect` / `DelayedAbility` / 기타) | `ActionDock.cardAbilities` 또는 `ReactionStack` (윈도우 종류에 따라) — 절대 누락 없음 |
| `TargetLabel` | **컨텍스트 기반 해석**: ① 스킬 테스트 커밋 단계 + 손패 `CardIdTarget` → `HandFan` 커밋 발광 + 커밋 슬롯, ② 액션 윈도우 + 손패 `CardIdTarget` → `HandFan` 플레이 발광 + `ActionDock.playCard`, ③ 액션 윈도우 + 이동 `LocationTarget` → `ActionDock.move` + 장소 하이라이트, ④ 타겟팅 프롬프트 (`InvestigatorTarget`, `EnemyTarget`, `AssetTarget`, `LocationTarget`, `TreacheryTarget`, `ChaosTokenTarget`, `ConcealedTarget`, `LabeledTarget` 등) → 보드 하이라이트 **동시에** `TargetPromptBar` 안에 클릭 가능한 대상 칩(포트레이트/카드 썸네일+이름) 제공! ⑤ 엔티티를 보드에서 못 찾는 `TargetLabel` → `FallbackChoice`로 100% 노출 |
| `Label` / `CostLabel` / `TooltipLabel` / `InvalidLabel` / `Info` / `Done` | `CenterFocusChoiceModal` (또는 윈도우 종료용 `Done`은 `ReactionStack.skipChoice` / 프롬프트 하단 버튼) |
| `CardLabel` / `CardPile` / `ChaosTokenLabel` / `ChaosTokenGroupChoice` / `SkillLabel` / `SkillLabelWithLabel` / `PortraitLabel` / `TarotLabel` / `ConnectionLabel` / `KeyLabel` / `GridLabel` / `ScenarioLabel` / `EffectActionButton` | 각각 전용 시각 렌더러(`CenterFocusChoiceModal` 또는 해당 보드 요소 + 명시적 버튼 미러)로 1:1 매핑 |
| **기타/미분류 `Message`** | **`UnclassifiedFallback` 슬롯에 무조건 렌더링** (디버그 경고 로그 출력 + 클릭 시 `choose(index)` 정상 동작) |

---

## 3. 목표 화면 레이아웃 (Digital Edition UX)

```text
+---------------------------------------------------------------------------------+
| [Class]          [ Agenda Pill (Doom 1/5) ]  [ Act Pill (Clues 0/4) ]  [Log][☰] |
+-----------------+-----------------------------------------------+---------------+
| [Investigator]  |                                               |   Phase Bar   |
| [Portrait +     |              CENTER LOCATION MAP              |   [I][II]     |
|  Slot Grid:     |    (Locations + Connections + Portraits +     |   [III][IV]   |
|  Hand/Arcane/   |     Engaged Enemy Thumbnails on Characters)   |               |
|  Acc/Body/Ally] |                                               | Reaction/Fast |
|                 |         (Optional: Center Focus Stage         | Trigger Stack |
| [Stats Card]    |          for Skill Test / Reveal / Fight      |  - [Card] ... |
|  HP / SAN       |          Method Picker / Damage Soak /        |  - [Card] ... |
|  Res / Clues    |          Targeting Prompt + Fallback)         |  - [Skip]     |
|  4 Skills       |                                               |               |
|  Actions ● ● ○  |                                               | [Seat Switch] |
+-----------------+                                               | (Multi-hand / |
| [Action Dock]   |                                               |  Co-op)       |
| [Investigate]   |   [Engaged Threat   [ Fanned Hand Cards ]     +---------------+
| [Fight] [Move]  |    Mini Cards]      (playable/committable     | [Chaos Bag]   |
| [Evade][Engage] |                      auto-highlighted)        | [Deck][Disc]  |
| [Draw][Resource]|                                               | [Enc] [EDisc] |
| [Card Abilities]|                                               |               |
| [End Turn]      |                                               |               |
+-----------------+-----------------------------------------------+---------------+
```

---

## 4. 핵심 UI 모듈 상세 설계

### 4.1 우측 `PhaseAndReactionDock.vue` (보라색 코너 반응 격발 문제 종결)
- 우측 상단에 라운드 4단계(`I 신화 · II 조사 · III 적 · IV 정리`) + 현재 세부 스텝(`phaseStep`) 툴팁 표시.
- 그 바로 아래 **고정 위치**에 `ReactionStack` 표시:
  - 헤더에 윈도우 원인 표시 (`AbilityLabel.windows[0].windowType.tag` 한글/영문 해석, 예: `적 출현 반응`, `능력 테스트 후 반응`, `강제 효과`, `자유 격발`).
  - 각 항목은 **카드 미니 썸네일 + 카드명 + 능력 요약 + 비용 배지**로 구성된 클릭 가능한 카드 버튼.
  - 마우스를 올리면 보드 위 출처 카드가 즉시 발광(양방향 하이라이트) + 풀 카드 `CardOverlay` 확인 가능.
  - 솔로 다인플 시 다른 조사자 좌석에 열린 반응/강제 창도 조사자 포트레이트 배지와 함께 여기 통합 표시하고 클릭 시 자동 시점 전환.
  - 하단에 `건너뛰기 / 계속 (Skip Triggers)` 버튼 고정 배치.

### 4.2 좌하단 `ActionCommandDock.vue` + `ActionPickerModal.vue` (지금 할 수 있는 행동 명확화)
- 8대 기본 행동(`조사`, `전투`, `이동`, `회피`, `교전`, `드로우`, `자원`, `턴 종료`)을 항상 같은 자리에 배치.
- 가능한 행동만 활성화하고, `교전(Engage)`이나 시나리오/주요목적 특수 행동은 눈에 띄게 강조 ([03_..._02.jpg](./steam/extras_frames/03_20d56f8187283e05f7a34ee3c46d7b56_02.jpg) 참고).
- **스마트 실행**:
  - 후보가 1개면 클릭 즉시 실행.
  - 전투/회피/조사 수단이 여러 개면 [t_21s.jpg](./video/t_21s.jpg) 스타일의 **중앙 `ActionPickerModal`** 오픈 → 좌측 대상 카드(적/장소) + 우측 사용 가능한 수단 목록(예: `야구 방망이로 전투 (전투 4 vs 난이도 4, 피해 2)` vs `기본 전투 (전투 2 vs 난이도 4, 피해 1)`).
  - 이동 대상이 여러 곳이면 보드의 이동 가능 장소만 강하게 강조 + 상단 안내 배너("이동할 장소 클릭 / 취소") + 배너 내 장소 칩으로도 바로 선택 가능.
  - 카드/장소/시나리오의 기타 `ActionAbility`는 `ActionDock`의 `카드/특수 행동` 섹션에 카드 썸네일 버튼으로 나열.

### 4.3 장소 위 캐릭터 중심 교전 적 썸네일 (`CharacterThreatCluster.vue`)
- [Location.vue](../../frontend/src/arkham/components/Location.vue)에서 각 조사자 포트레이트(`Investigator :portrait="true"`)를 **캐릭터 클러스터**로 확장.
- `Object.values(game.enemies).filter(e => e.engagedInvestigators.includes(investigator.id))`로 해당 조사자와 교전 중인 적을 가져와 **조사자 포트레이트 바로 위/옆에 적 아트 썸네일 미니 카드**로 부착([t_31s.jpg](./video/t_31s.jpg) 참고).
  - 붉은 교전 테두리로 "이 캐릭터에게 붙은 적"임을 시각화.
  - 남은 체력/피해 배지, 소진(Exhausted) 기울임, Hunter/Aloof/Massive 배지 표시.
  - 비교전 적(`AtLocation`)은 장소 상단에 분리 표시해 교전/비교전 상태를 즉시 구분.
- **직접 인터랙션**:
  - 적 썸네일 호버 → `CardOverlay`로 풀 카드(한글 번역 포함) 즉시 확인.
  - 적 썸네일 클릭 → 내가 그 적에게 할 수 있는 행동(`Engage`, `Fight`, `Evade`, `Parley`)이 1개면 바로 실행, 여러 개면 `ActionPickerModal` 오픈.
  - 이제 동료에게 붙은 적을 `Engage`하기 위해 동료 탭의 위협영역을 뒤질 필요가 전혀 없음.

### 4.4 중앙 포커스 스테이지 (`CenterFocusStage.vue`)
- **스킬 테스트 (`SkillTestFocusModal.vue`)**: [screenshot_05.jpg](./steam/screenshot_05.jpg), [23_..._02.jpg](./steam/extras_frames/23_790d417f072c9731d00e4af970057091_02.jpg), [t_34s.jpg](./video/t_34s.jpg) 스타일. 좌측 원인 카드 + 우측 양피지(`내 능력치 vs 난이도`, 중앙 혼돈 주머니/토큰, 커밋 슬롯, `토큰 뽑기` → `성공/실패` 스탬프 + 수정치 상세 → `계속`), 하단 손패는 커밋 가능 카드만 발광, 같은 장소 동료 지원 시 우상단 `SWITCH PLAYER`, 우상단 최소화(`—`) 버튼으로 보드 엿보기 지원.
- **피해/공포 할당 (`DamageSoakModal.vue`)**: [15_..._01.jpg](./steam/extras_frames/15_2d4882e67eb6942b12f4e3fcd757bf30_01.jpg) 스타일. 피해/공포 소크 선택지 감지 시 조사자 + 소크 가능 자산만 중앙에 모아 표시하고 클릭 할당 → 확정.
- **카드/장소/적 공개 (`CardRevealFocusModal.vue`)**: [screenshot_01.jpg](./steam/screenshot_01.jpg), [screenshot_04.jpg](./steam/screenshot_04.jpg) 스타일. 좌측 대형 카드 + 우측 양피지 룰/컨텍스트 + `계속`.
- **타겟팅 프롬프트 & 범용/폴백 모달 (`TargetPromptBar.vue`, `GenericChoiceModal.vue`)**: 어떤 특수 `TargetLabel`이나 미분류 `Message`라도 보드 하이라이트와 함께 클릭 가능한 칩/버튼 리스트를 제공해 선택지 보존 법칙을 100% 보장.

### 4.5 주변부 HUD 슬림화
- **상단 중앙 `ScenarioTopBar.vue`**: Act/Agenda를 콤팩트 가로 필(썸네일 + 제목 + 파멸/단서 카운터)로 배치, 호버 시 풀 카드, 진행 가능 시 황금 글로우.
- **좌측 `InvestigatorHudDock.vue`**: 포트레이트 + 장비 슬롯 미니 그리드(손×2, 마법×2, 액세서리×1, 신체×1, 동료×1, 탄약/충전 배지) + 콤팩트 스탯/행동 바 + 동료 조사자 전환 스트립.
- **하단 `HandFan.vue` + 위협영역 미니 스트립 + 우하단 혼돈 주머니/덱 도크**: 손패 부채꼴 배치, 플레이/커밋 가능 카드 자동 돌출·발광, 내 위협영역 카드 상시 미니 노출.

---

## 5. 단계별 구현 로드맵

### Phase 0: 백엔드 프로토콜 해석기 코어 (`protocolEnvelope` + `interpretGameChoices`)
- [x] `frontend/src/arkham/interpreter/protocolEnvelope.ts`: `Question` 래퍼 언래핑, 멀티 좌석 질문 통합, `windowType.tag` 컨텍스트 해석
- [x] `frontend/src/arkham/interpreter/interpretGameChoices.ts`: 32종 `Message` + 14종 `AbilityType` + `Target` 완전 분류 + **선택지 보존 법칙(`0..N-1` 무누락) 런타임 검증 및 Fallback 슬롯**
- [x] `frontend/src/arkham/composables/useBoardHighlight.ts`: HUD ↔ 보드 양방향 호버 하이라이트 스토어
- [x] `frontend/tests/actionHubInterpreter.test.mjs`: 모든 프로토콜 변형, 멀티핸드 반응 창, ghost 능력, 피해 소크, 스킬 테스트, 미분류/홈브류 폴백 단위 테스트 작성 및 통과

### Phase 1: 핵심 UX 통증 즉시 해결 (Reaction Stack + Action Dock + 캐릭터 적 썸네일)
- [x] 우측 `PhaseAndReactionDock.vue` 구현 및 `Scenario.vue` 연결
- [x] 좌하단 `ActionCommandDock.vue` + 중앙 `ActionPickerModal.vue` 구현
- [x] `Location.vue`에 `CharacterThreatCluster.vue` 통합 (조사자 포트레이트 옆 교전 적 썸네일 + 직접 Engage/Fight/Evade)
- [x] `TargetPromptBar.vue` + 미분류 Fallback 바 연결 (해석기 출력의 모든 선택지가 100% 클릭 가능하도록 연결)

### Phase 2: 중앙 포커스 스테이지 (Skill Test / Damage Soak / Card Reveal)
- [x] `SkillTestFocusModal.vue` 구현 (기존 `SkillTest.vue` 대체, 2단 카드+양피지, 모달 내 손패 커밋, 동료 지원 전환, 성공/실패 스탬프, 보드 엿보기 최소화)
- [x] `DamageSoakModal.vue` 구현 (적 공격/음모 피해·공포 할당 전용 모달)
- [x] `CardRevealFocusModal.vue` 고도화 (적 스폰 / 장소 공개 / 조우 카드 공개 2단 양피지 포커스 + 보드 엿보기 최소화)

### Phase 3: 전체 테이블 HUD 리레이아웃 (Digital Edition 완성)
- [x] 상단 `ScenarioTopBar.vue` (Act/Agenda 콤팩트 필 + 시나리오 덱/타로 맵 우하단 트레이)
- [x] 좌측 `InvestigatorHudDock.vue` (포트레이트 + 2열 장비/빈슬롯 칩/자산 그리드 + 1열 풀블리드 위협·부착물·특수 효과 + 스탯/행동 바)
- [x] 하단 `HandFan` (`Player.vue`) + 우하단 4슬롯 덱/버림/조우/혼돈 주머니 독 (`BottomDeckDock.vue`)
- [x] 기존 `Player.vue` 데스크톱 거대 `.in-play` 영역 제거 및 시나리오 특수 기믹(`CthulhuBoard`, `ConcealedCard`, `DreamZone`, `ScenarioDeck`, `VictoryDisplay`, `Debug` 도구 등) 호환 검증

### Phase 4: 시각적 폴리싱 & 한국어 UX 다듬기
- [x] 아컴 다크 코스믹 테마, 양피지 패널, 황동 테두리, 공통 `--gothic-*` 디자인 토큰 정돈
- [x] `windowType.tag` 및 액션/트리거/전수 프롬프트(`resolvePromptHeader`)·ST.7 동시 결과 순서 한국어(`ko`) 번역 정교화
- [ ] (선택) 슬롯 탭 기반 덱 빌더 UI 개선 (`screenshot_03.jpg` 참고)

---

## 6. 기술적 확인 사항
1. **백엔드 변경 0줄로 시작 가능**: `AbilityLabel.windows[0].windowType.tag`가 이미 프론트엔드 타입([Message.ts](../../frontend/src/arkham/types/Message.ts#L342-L361))에 디코딩되어 내려오므로, 반응 창 원인 표시까지 프론트엔드 해석기만으로 즉시 구현 가능합니다.
2. **기존 단축키 & 한글 오버레이(`CardOverlay.vue`) 100% 유지**: Space/Enter, Undo 단축키와 기존 카드 번역/오버레이를 새 레이아웃에서도 그대로 유지합니다.
3. **안전한 폴백 테스트**: 해석기 단위 테스트에서 의도적으로 알 수 없는 `Target.tag`, 커스텀 `HomebrewAction`, 보드에 없는 `Source`(ghost ability)를 주입해 **단 하나의 선택지 인덱스도 유실되지 않음**을 CI 수준으로 검증합니다.

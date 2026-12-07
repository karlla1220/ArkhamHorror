# Visual Polish Backlog (로직 완료 후 일괄 반영)

> 로직·프로토콜·레이아웃 구조 완결 이후 공식 Steam 디지털 에디션 스크린샷 기준으로 일괄 적용할 시각 개선 목록입니다.

## 1. 상단 `ScenarioTopBar` & 시나리오 덱/타로 트레이 (완료)
- [x] **불필요한 뱃지 제거**: `주요사건 2a 2/4`, `주요목적 1a 1/4` 같은 텍스트 뱃지·단계 번호 제거 → 공식 UI처럼 **[아트] + [카드 제목]** 중심의 깔끔한 구성으로 정리.
- [x] **파멸 표기**: `"파멸 0/7"` 텍스트 박스 대신 **파멸 아이콘(`doom.png`) + `0 / 7`** 수치만 표시.
- [x] **카드 썸네일 크기/크롭 및 행동 화살표**: 상단 바 높이를 `66px`로 키우고 `92×52px` 프레임에 Agenda 좌측 일러스트·Act 우측 일러스트 크롭 적용, 행동 가능 시 금색 화살표 버튼(`→ 탐사`, `✦ 진행 가능` 등) 노출.
- [x] **시나리오 덱 / 타로 카드 재배치**: 데스크톱에서 `ScenarioDeck`(탐사 덱 등)과 `TarotCard`를 맵 우하단 세로 트레이(`.map-scenario-tray`)로 이동해 상단 빈 선반 자동 열림 제거.

## 2. 혼돈 토큰 참조 (항상 접근 가능 유지) (완료)
- [x] 혼돈 토큰 효과는 행동 전략 결정에 직접 영향을 미치므로, 토큰이 공개된 순간뿐 아니라 **항상 조회 가능**해야 함.
- [x] 로직 계층(`buildScenarioSymbolTokenReference`)을 `ScenarioTopBar` 심볼 칩·`ChaosBagWindow`·`SkillTestFocusModal`뿐 아니라 우하단 `BottomDeckDock` 원형 혼돈 주머니 메달리온 + 심볼 빠른 참조 스트립까지 연결 완료 (`ChaosBagWindow` 고딕 옵시디언/브래스 테마 정돈 포함).

## 3. 하단 손패·덱 영역 (`HandFan` & 우하단 덱/버림/혼돈 주머니) (완료)
- [x] 중앙 부채꼴 손패(`Player.vue` `.hand-fan` + `HandCard.vue` 금색 발광·호버 부상·콤팩트 손패 수 알약) 구현.
- [x] 우하단 4슬롯 고딕 트레이(`BottomDeckDock.vue` + `Draw.vue` 빈 버림 슬롯 프레임): `[조사자 덱][조사자 버림] | [조우 덱][조우 버림]` + 상단 혼돈 주머니 메달리온·심볼 칩·승점 알약 배치 완료.

## 4. 공통 고딕 프레임·타이포·여백 (완료)
- [x] `frontend/src/styles/tokens.css`에 공통 `--gothic-*` 디자인 토큰(`--gothic-serif`, `--gothic-obsidian-*`, `--gothic-brass-*`, `--gothic-parchment-*`, `--gothic-frame-shadow`, `--gothic-btn-*`) 정의.
- [x] `CardRevealFocusModal`, `GenericChoiceModal`, `ActionPickerModal`, `SkillTestFocusModal`, `DamageSoakModal`, `DrawSpotlight`, `TargetPromptBar`, `ActionCommandDock`, `ChaosBagWindow`의 이중 브래스 테두리·양피지 헤더·세리프 타이포·버튼 톤앤매너 통일 완료.

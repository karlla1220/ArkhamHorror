# 앱 안 덱 향상 (AI 추천) — 계획

대상: ArkhamDB·arkham.build를 못 쓰는 초보자. 지금은 외부 덱빌더가 없으면 덱을 향상할 수 없다
(`UpgradeDeck.vue`: 외부 덱 열기 → 업데이트 가져오기, URL, JSON, 향상 없이 계속).

시안: https://claude.ai/artifact/MmUJ89pXgmqyDrWMTSiAM1

## 무엇을 만드나

덱 향상 화면에 "AI 추천으로 향상" 탭을 더한다. 입력은

- 사용자 덱 (캠페인에 저장된 지금 덱)
- 사용 가능 XP
- 덱 설명서: 덱을 불러온 ArkhamDB·arkham.build 덱의 `description_md`. 없으면 빼고 보낸다.
- 넣을 수 있는 카드: 조사자 덱 구성 규칙 + 이 앱에 구현된 카드 + XP 안쪽
- 성향 프리셋: 균형 / 전투 강화 / 단서 조사 / 생존 / 자원·드로우 / 덱 설명서대로
- 한 줄 요청 (선택)

출력은 **교체안 목록**: 한 줄 = 빼는 카드 1장 → 넣는 카드 1장, XP 비용, 왜 바꾸나, 이렇게 쓰세요.
사용자가 고른 줄만 적용한다. 덱 장수는 그대로다 (교체가 기본 단위).
직접 교체(카드를 골라 바꾸기)도 같은 줄 형식으로 넣을 수 있게 한다. AI가 없어도 쓸 수 있는 길이다.

## 정해진 것

- 향상은 카드 교체를 기본으로 한다. 0레벨 → 0레벨 교체도 XP가 든다 (특수 카드가 없으면 1).
- 멀티 흐름은 그대로: 대표가 "덱 향상"을 열고, 각 좌석이 자기 조사자를 향상한다.
- ArkhamDB·arkham.build·JSON 경로는 지금 그대로 둔다.

## XP 계산: 우리 코드로 새로 쓴다

ArkhamDB의 향상 XP 계산은 브라우저 JS(`app.deck_history.js` `all_changes()`)에 있지만
저장소에 라이선스가 없고 `composer.json`이 `"license": "proprietary"`다. **코드를 옮기면 안 된다.**
arkham.build(`frontend/src/store/lib/deck-upgrades.ts`)는 AGPL-3.0이라 옮기면 그 코드가 AGPL이 된다.
그래서 규칙을 보고 직접 쓴다. ArkhamDB의 동작은 "같은 덱이면 같은 숫자가 나와야 한다"는 기준으로만 쓴다.

1단계 규칙 (`frontend/src/arkham/deckUpgrade/xpCost.ts`, 테스트 포함):

| 경우 | 비용 |
|---|---|
| 새 카드 | 레벨, 최소 1 (0레벨도 1) |
| 예외(Exceptional) 새 카드 | 레벨 × 2 |
| 같은 이름 상위 레벨로 교체 | 레벨 차이 × 장수 (최소 1 없음) |
| 무수(Myriad) | 이름당 한 번만 |
| 테이보 `taboo_xp` | 레벨에 더함 |
| 서명·약점·스토리 카드 | 0 (교체 대상에서 뺌) |

2단계에서 더할 것: 0레벨 무료 교체 한도(Adaptable 2, Versatile 5, Ancestral Knowledge 5, Underworld Market 10,
추방 1장당 1, 더 못 넣게 된 카드), Arcane Research, Down the Rabbit Hole, Déjà Vu, 맞춤형 카드 체크박스.
1단계에서는 덱에 이 카드가 있으면 "이 덱은 XP를 정확히 계산할 수 없어요. ArkhamDB 탭을 쓰세요"를 띄우고 AI 탭을 막는다.

## 넣을 수 있는 카드

`public/cards_*.json`에 이미 `deck_options`, `deck_limit`, `xp`, `exceptional`, `myriad`가 있다 (지금은 `ArkhamDBCard` 타입에 선언만 안 됨).
여기에 `public/cards.json`(이 앱에 구현된 카드)과 교차하고, 기존 `deckRestrictionError`로 시나리오 제한을 한 번 더 건다.

## AI 호출

- **프론트가 요청 내용을 만든다**: 덱 카드(이름·레벨·텍스트), 후보 카드(같은 형식), XP, 덱 설명서, 성향, 요청, 언어.
- **백엔드는 대리 호출만 한다**: `POST arkham/games/:id/decks/:iid/upgrade-advice`. 고정 system 프롬프트 + JSON 스키마
  (`output_config.format`)로 Claude API를 부르고 키를 숨긴다. Haskell에는 공식 SDK가 없어 `/v1/messages`를 HTTP로 직접 부른다.
  좌석당 향상 1회에 요청 횟수 제한을 둔다.
- **결과는 믿지 않는다**: 프론트가 각 줄을 다시 검사한다 — 빼는 카드가 덱에 있는지, 넣는 카드가 후보에 있는지,
  XP를 우리 계산기로 다시 매긴다. 틀린 줄은 버린다. 화면의 XP 숫자는 항상 우리 계산이다.
- 응답 언어는 화면 언어. 카드 이름은 `cards_<lang>.json`의 이름을 보내고 코드로 돌려받는다.

비용 어림 (후보 ~200장 기준 입력 ~20K 토큰, 출력 ~1.5K): Opus 5.5 약 $0.11, Sonnet 5.5 약 $0.06, Haiku 5.5 약 $0.003 / 요청.

## 적용

교체를 반영한 decklist(`slots`, `taboo_id`, `meta`, `sideSlots` 유지)를 기존 `upgradeDeck(gameId, iid, undefined, deckList)`로 보낸다.
같이 `xpSpent`를 보내고, 백엔드는 이 값이 있을 때만 `spentXp += xpSpent`로 기록한다 (없으면 지금처럼 `spentXp := xp`).
그래서 남은 XP가 다음 향상으로 넘어간다. 백엔드는 `0 ≤ xpSpent ≤ 남은 XP`만 확인한다.

## 같은 화면 규칙

추천과 체크 상태는 제출 전 입력(URL을 쳐 넣는 것과 같다)이라 화면에만 있다. 새로고침하면 사라지고 다시 요청해야 한다.
적용 뒤에는 바뀐 덱과 XP만 남고, 이것은 백엔드 상태에서 다시 그려진다.

## 단계

1. XP 계산기 + 테스트 (프론트만)
2. 후보 카드 거르기 + 직접 교체 UI (프론트만) — 여기까지로도 AI 없이 앱 안 향상이 된다
3. 백엔드: `xpSpent` 받기
4. 백엔드: AI 대리 호출 엔드포인트
5. AI 추천 탭 UI (시안대로)
6. 2단계 XP 규칙

## 아직 정할 것

- 모델: Opus 5.5(기본 권장) / Sonnet 5.5 / Haiku 5.5. 비용은 서버 운영자가 낸다.
- API 키를 어디에 두나 (Mac mini 배포 스택의 환경 변수).
- 추천과 "이렇게 쓰세요"를 적용 뒤에도 남길까 (예: 카드 툴팁). 남기려면 백엔드 저장이 필요하다.
- "가용 카드"에 보유 확장 필터가 필요한가. 지금 앱에는 사용자 보유 카드 정보가 없다.
- 캠페인 덱을 `slots`로 바꿀 때 무작위 약점(`01000`)과 시나리오 중 얻은 카드(스토리 자산 등)를 어떻게 다룰지 확인 필요.

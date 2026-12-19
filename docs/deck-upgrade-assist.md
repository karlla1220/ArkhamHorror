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
사용자가 고른 줄만 적용한다. 덱 장수는 그대로다 (교체가 기본 단위, 영속 카드는 아래처럼 예외).
직접 교체(카드를 골라 바꾸기)도 같은 줄 형식으로 넣을 수 있게 한다. AI가 없어도 쓸 수 있는 길이다.

## 정해진 것

- 향상은 카드 교체를 기본으로 한다. 0레벨 → 0레벨 교체도 XP가 든다 (특수 카드가 없으면 1).
- 빼는 카드 없이 넣는 줄도 있다 (`swapSession.ts`의 `finished`). 덱 장수에 들지 않는 영속 카드, 그리고 다재다능처럼
  덱 장수를 늘리는 카드가 만든 자리를 채우는 카드다. 영속 카드에 뺄 카드를 골라도 그 카드는 덱에 남는다(같은 이름의
  하위 레벨만 예외). 덱이 모자라면 줄은 막지 않고 "N장을 더 넣어야 해요"로 알린다.
- 향상으로 살 수 없는 카드는 후보에서 뺀다: "Purchase at deck creation" 카드, 그리고 연구(Researched) 카드는 덱에 하위 레벨이
  있고 캠페인 일지에 그 기록이 있을 때만 나온다(백엔드 카드 정의의 `Researched` 키워드가 기록 이름을 준다).
- 추방된 카드는 백엔드가 캠페인 덱에서 빼지도, 따로 알려 주지도 않는다. 그래서 추방한 자리를 0레벨 카드로 무료로 채우는
  규칙은 앱 안 향상에서 쓸 수 없다 (외부 덱빌더로 한다).
- 멀티 흐름은 그대로: 대표가 "덱 향상"을 열고, 각 좌석이 자기 조사자를 향상한다.
- ArkhamDB·arkham.build·JSON 경로는 지금 그대로 둔다.

## XP 계산: arkham.build 로직을 옮긴다

결정 (2026-12-13): AGPL을 받아들이고 arkham.build(`frontend/src/store/lib/deck-upgrades.ts`, AGPL-3.0)의 로직을
우리 타입에 맞게 옮긴다. ArkhamDB(`app.deck_history.js`)는 라이선스가 없어(`"license": "proprietary"`) 코드를 쓰지 않는다.
규칙은 전부 구현한다: 0레벨 최소 1, 예외, 무수, 테이보, 이름별 업그레이드, 같은 레벨 교체, 0레벨 무료 교체
(Adaptable, 덱 장수를 늘리는 카드, 추방, 영구 카드로 업그레이드, 덱 한도 감소), Arcane Research, Down the Rabbit Hole,
Déjà Vu, 맞춤형 체크박스, 추가 덱, 덱 한도를 무시하는 카드.

- 1단계 (끝남): 로직만 따로 — `frontend/src/arkham/deckUpgrade/` (`xpCost.ts`, `resolve.ts`, `cardUtils.ts`, `types.ts`).
  테스트 `frontend/tests/deckUpgradeXp.test.mjs`: arkham.build 케이스 57개(덱 픽스처 + 카드 데이터를 arkham.build 스텁에서 잘라
  `tests/fixtures/deckUpgrade/`에 둠) + 우리 케이스 7개(시안의 교체 숫자). ArkhamDB에는 테스트가 없다.
- 2단계 (끝남): 우리 데이터로 — `arkhamDbSource.ts`가 `cards_<lang>.json`과 `public/taboos.json`을 XP 계산에 연결한다.
  - 테이보: `fetch-card-data.cjs`가 ArkhamDB `/api/public/taboos/`를 `public/taboos.json`으로 받는다 (`id` = 덱의 `taboo_id`).
    카드 위에 얹는 필드는 arkham.build와 같다: `xp`(테이보 XP), `exceptional`, `customization_options`.
  - 덱 장수를 늘리는 카드(Versatile 5, Ancestral Knowledge 5, Underworld Market 10)는 ArkhamDB 데이터에 없어서 표로 둔다.
  - 브라우저가 받는 줄인 카드 파일(`slim-cards.cjs`)에 `exceptional`, `myriad`, `permanent`, `deck_limit`, `customization_options`를 더했다 (gzip 기준 약 1% 증가).
  - 같은 arkham.build 케이스 52개가 우리 데이터로도 통과한다. 테이보 XP나 덱 장수 표를 빼면 관련 5개가 실패한다.

## 넣을 수 있는 카드와 덱 규칙

arkham.build의 카드 필터와 덱 규칙 검사를 buildql만 빼고 옮겼다 (`deckAccess.ts`, `deckValidation.ts`, AGPL).
- `canIncludeCard(deck)`: 카드 한 장을 이 조사자가 넣을 수 있나 (교체 후보 목록용, 장수 집계 없음).
- `validateDeck(deck, source)`: 덱 전체 — 덱 크기, deck_options의 `limit`/`atleast`/`not`, 이름별 장수, 서명 카드, 약점, 금지 카드, 추가 덱.
- 테스트 `frontend/tests/deckValidation.test.mjs`: arkham.build 케이스 105개(두 데이터 모두), 우리 케이스 4개(롤랜드, 제니의 "다른 클래스 0레벨 5장").
- 우리 데이터 결함으로 보류(todo) 7개: 프로모 마리 99002/99003(`duplicate_of_code` 없음), 평행 짐의 별도 덱 규칙 없음, 조 다이아몬드의 Insight 11장 옵션 없음.
- ArkhamDB 데이터에 없는 덱 옵션·덱 크기(다재다능, 수집가, 선조의 지혜, 홀로 서기, 강요된 학습, 지하 지원)는 `arkhamDbSource.ts`에 표로 둔다.
- 빠진 것: 제한 카드 풀(실드), 팬메이드, 맞춤형 카드의 "가능한 구성 중 하나라도" 판정.
- 구현된 카드인지는 따로 걸러야 한다: 백엔드 `Api.fetchCards`(`useCardStore`). 시나리오 제한은 기존 `deckRestrictionError`.

## AI 호출

- **advisor 서비스 (`advisor/`, Node + Vercel AI SDK)**: 앞서 생각한 pydantic-ai(Python)·백엔드 대리 호출 대신.
  같은 TypeScript라 프론트의 규칙 코드(`deckUpgrade/`)를 그대로 묶어 서버에서 검사·재시도까지 끝낸다. 백엔드 코드는 바꾸지 않는다.
  - 브라우저 → 같은 도메인 `/advisor/` (prod.nginxconf가 요청마다 Docker DNS로 찾음, Vite dev 프록시) → advisor → 모델.
  - advisor는 로그인 토큰(`Authorization: Token <jwt>`)의 서명만 백엔드와 같은 `JWT_SECRET`으로 확인한다 (HS256, 사용자 id는
    `jwt` 클레임). 백엔드에는 묻지 않는다. 덱·meta·테이보·XP는 브라우저가 보낸 값을 쓴다: 추천은 조언일 뿐이고,
    화면이 `upgradeStats`로 다시 매기며, 진짜 관문은 백엔드의 덱 향상 엔드포인트다.
  - 요청 상한: 사용자 + 게임 + 조사자마다 `ADVISOR_MAX_CALLS`번 (advisor 메모리, 기본 5, 재시작해야 초기화).
  - 환경 변수: `ADVISOR_MODEL=제공자:모델` (`anthropic:claude-haiku-5-5`, `google:gemini-4-hydrogen`, `openai:…`, `deepseek:…`,
    `compatible:<모델>` + `ADVISOR_BASE_URL`·`ADVISOR_API_KEY`), 제공자 키 `ANTHROPIC_API_KEY` / `GOOGLE_GENERATIVE_AI_API_KEY` /
    `OPENAI_API_KEY` / `DEEPSEEK_API_KEY`, `JWT_SECRET`(web과 같은 값). 켜는 법은 `ko/macmini/README.md`.
  - advisor가 없거나 502/503/404면 화면은 AI 부분만 숨긴다.
  - 언어: 모델에게는 영어로만 묻고(표도 영어 이름·영어 텍스트), 모델은 영어로 답하며 카드를 이름이 아니라 `[[code]]`로만 부른다
    (표에 없는 코드를 쓰면 그 교체안은 규칙 실패로 다시 묻는다). 영어가 아니면 교체안마다 따로 번역 호출을 한다
    (BGTrans의 `deck_advice` 프롬프트·용어집을 그대로 복사한 `advisor/prompts/deck_advice/`, 사고 수준 low;
    `ADVISOR_TRANSLATE_MODEL`, 기본은 `ADVISOR_MODEL`. 권장: `openrouter:google/gemma-4-31b-it` + `OPENROUTER_API_KEY` —
    2026-12-13 `advisor/scripts/eval-translate.ts`로 Gemini 4 Hydrogen과 품질이 같고 약 2배 빠르고 약 20배 쌌다).
    번역문에 원문에 없던 카드가 생기거나 원문의 카드·숫자가 빠지면 한 번 더 번역하고, 그래도 그러면 영어를 쓴다
    (같은 카드를 한 번 더 부르는 것은 허용).
    마지막으로 `names.ts`가 `[[code]]`를 `cards_<lang>.json`의 카드 이름으로 바꾸고 바로 뒤 한국어 조사(은/는, 이/가, 을/를, 과/와, 으로/로 …)를
    이름의 받침에 맞춘다. 브라우저는 최종 문장을 받고, 모델의 영어 원문은 `swap.raw`에 함께 온다.
  - 프롬프트(`advisor/src/prompt.ts`): 덱·후보 카드를 머리글 있는 마크다운 표로 준다 (이름·레벨·
    우리 계산기의 "XP to swap in"·자원 비용·클래스·종류·슬롯·특성·기술 아이콘·체력/정신력·전체 텍스트(마크업은 말로)).
    XP 규칙을 그대로 적고, 이유 문장에 XP·자원 숫자를 쓰지 말라고 한다. 조사자 블록(능력치·능력·엘더 사인·덱 구성 규칙·트라우마),
    덱 요약, 팀(다른 조사자), 캠페인(이름·방금 한 시나리오·다음 시나리오)도 넣는다.
  - 캐시: 고정 부분(규칙·조사자·팀·캠페인·덱 설명서·표)을 앞에, 요청마다 바뀌는 부분(XP·방향·한 줄 요청)을 뒤에 둔다.
    Anthropic은 고정 부분 끝에 캐시 지점, Gemini는 같은 앞부분을 스스로 캐시한다. 같은 요청은 advisor가 결과를
    SQLite에 기억해(키에 지시문도 들어가서, 지시문이 바뀌면 옛 답을 쓰지 않는다; `ADVISOR_CACHE_DB`, compose는 볼륨 `/data`; 최대 `ADVISOR_CACHE_MAX`=2000행, 30일) 모델 호출과 요청 상한 없이 다시 보낸다. 오류로 끝난 답은 저장하지 않는다.
  - 스트리밍: `POST /advise`는 NDJSON — 규칙을 통과한 교체안마다 바로 `pick`(id, out, in), 그 글이 번역·이름 치환되면
    `detail`(같은 id: reason, how, 대체 후보와 메모, `raw`), 다시 물을 때 `retry`, 끝까지 틀린 것은 `dropped`
    (이미 보낸 pick을 거둘 때는 id와 함께), 마지막에 `done`(모델, 호출 수, 토큰을 추천·번역 호출로 나눠서: 입력·출력·
    reasoning·캐시 읽기·쓰기). 화면은 pick이 오면 줄을 바로 그리고 detail이 오면 글을 채운다.
  - `ADVISOR_THINKING=low|medium|high`: 추천 호출의 생각 정도 (Gemini thinkingLevel, Anthropic effort). 번역은 low 고정.
    compose 기본값 high (사용자 결정, 2026-12-13: Gemini 4 Hydrogen·후보 469장에서 첫 pick/마지막 detail이 low 15/20초, medium 26/35초, high 45/51초).
  - 미리 묻기: 캠페인 계속 화면(대표가 계속/덱 향상을 고르는 곳)이 뜨면 각 좌석이 자기가 맡은 조사자 중 남은 XP가 있는 이의
    추천을 미리 요청한다(`deckUpgrade/prefetch.ts`, 결과는 버림). 향상 화면과 같은 함수(`deckUpgrade/adviceRequest.ts`)로 본문을
    만들어서 advisor의 응답 캐시가 향상 화면이 열릴 때 자동으로 보내는 요청에 바로 답한다. 조사자와 번 XP(`xp`)마다 한 번: XP를 남긴 향상 뒤 계속 화면이 다시 떠도 다시 묻지 않는다(다시 향상을 열면 그때 묻는다). 새로고침하면 한 번 더 묻는다.
  - 시험: `advisor/scripts/try.mjs`가 실행 중인 advisor에 샘플 요청(롤랜드, 코어 덱, XP 4, 전투)을 보내 줄마다 시간과 함께 찍는다.
    advisor를 `ADVISOR_DUMP_PROMPT=<파일>`(또는 `-`)로 띄우면 모델에 보내는 프롬프트를 그대로 남긴다.
- **응답 형식** (2026-12-13 결정): 한 번의 호출, 두 부분을 이 순서로. `picks` = { out, in } 1–10개, 순서가 우선순위
  (`out`은 뺄 수 있는 덱 카드, 영속 카드면 null. `in`은 표에 보인 후보 카드의 enum). `details` = picks와 같은 순서로 { reason: 두 문장 이내
  (왜 [[out]]을 빼고 왜 [[in]]이 나은지), how: 한 문장, alternatives: 최대 2개 { out, note: 12단어 이내 } — 대체 후보에는 이유 없음 }.
  묶음(core/scenario)은 없앴다. 후보 표는 줄임판(자원 비용·체력/정신력 없이, 텍스트는 앞부분 160자까지: "Fast." 같은 키워드만 남지 않게 문장을 이어 담는다), 덱 표는 전체 텍스트.
  업그레이드(같은 이름 상위 레벨)는 화면이 따로 보여 주므로 후보에 없다. 덱에 있는 카드의 같은 레벨 한 장 더는 규칙이 허락하면 후보다.
- **검사 → 재시도**: AI 응답은 그대로 쓰지 않는다. 교체안마다 우리 규칙으로 검사한다.
  - 빼는 카드가 지금 덱에 있고, 서명 카드·약점이 아니며, 같은 카드를 앞선 교체안들과 합쳐 가진 장수보다 많이 빼지 않는다.
  - 넣는 카드가 이 앱에 구현됐고 `canIncludeCard`를 통과한다.
  - 이 교체를 반영한 덱이 `validateDeck`를 통과한다 (장수 제한, 덱 크기, 이름별 장수 등).
  - `upgradeStats`로 다시 매긴 XP가 남은 XP 안이다 (앞서 고른 교체안과 합쳐서가 아니라 교체안 하나씩. 여러 개를 고를 때 합계는 화면이 막는다).
  - 다른 후보(대신 뺄 카드)도 같은 검사를 받고, 틀린 후보만 빠진다.
  틀린 교체안이 있으면 그 교체안과 틀린 이유("백과사전은 덱에 이미 2장이라 더 넣을 수 없음" 같은 문장)를 돌려주며
  그 자리를 채울 새 교체안만 다시 묻는다. **재시도는 최대 2번** (처음 포함 AI 호출 3번).
  끝까지 틀린 것은 버리고, 통과한 교체안만 보여 준다. 하나도 없으면 "추천을 만들지 못했어요"와 함께 모든 카드 탭을 권한다.
- **검사는 advisor에서**: 같은 규칙 코드를 advisor가 묶어 쓰므로 브라우저는 통과한 교체안만 받는다. 화면은 받은 교체안의 XP를 다시 계산해 보여 준다.
- **화면의 숫자는 항상 우리 계산**: XP·덱 규칙 표시는 AI가 말한 값이 아니라 검사 결과다.
- **AI는 추천 교체안 탭에서만 부른다.** 모든 카드 탭은 사용자가 직접 하는 곳이라 AI를 부르지 않는다.
- **흐름**: 추천 교체안 탭에서 반영할 교체안을 고른다 → 모든 카드 탭의 "이번 향상" 목록에 들어간다 →
  교체마다 빼는 카드나 넣는 카드를 눌러 바꿀 수 있다 (새 교체도 추가 가능).
  - 넣는 카드를 바꿀 때는 앞서 추천에 나왔던 카드가 먼저(어느 추천에서 나왔는지 표시), 그 아래 다른 카드.
  - 뺄 카드를 바꿀 때는 지금 덱 목록 (서명 카드·약점 잠김, 다른 교체에서 이미 뺀 장수 반영).
  - 고르는 목록에서 XP 부족·같은 이름 장수 초과 같은 규칙 위반은 미리 흐리게 막는다 (같은 규칙 코드).
  - 바뀐 교체가 AI가 준 짝(대안 포함) 중 하나와 같으면 그 이유를 보여 주고, 아니면 이유 없이 둔다.
- 응답 언어는 화면 언어. 카드 이름은 `cards_<lang>.json`의 이름, 규칙 텍스트는 `cards_en.json`에서 보내고 코드로 돌려받는다.

비용 어림 (후보 ~200장 기준 입력 ~20K 토큰, 출력 ~1.5K): Opus 5.5 약 $0.11, Sonnet 5.5 약 $0.06, Haiku 5.5 약 $0.003 / 요청.

## 적용

교체를 반영한 decklist(`slots`, `taboo_id`, `meta`, `sideSlots` 유지)를 기존 `upgradeDeck(gameId, iid, undefined, deckList)`로 보낸다.
같이 `xpSpent`를 보내고, 백엔드는 이 값이 있을 때만 `spentXp += xpSpent`로 기록한다 (없으면 지금처럼 `spentXp := xp`).
그래서 남은 XP가 다음 향상으로 넘어간다. 백엔드는 `0 ≤ xpSpent ≤ 남은 XP`만 확인한다.

## 같은 화면 규칙

추천과 체크 상태는 제출 전 입력(URL을 쳐 넣는 것과 같다)이라 화면에만 있다. 새로고침하면 사라지고 다시 요청해야 한다.
적용 뒤에는 바뀐 덱과 XP만 남고, 이것은 백엔드 상태에서 다시 그려진다.

## 단계

1. XP 계산 로직 + 테스트 (끝남)
1b. 우리 카드 json + 테이보 데이터로 바꾸기 (끝남)
2. 후보 카드 거르기 + 직접 고치기 화면 (끝남, `6eb81eb090` — 실제 캠페인 향상은 아직 확인 전) + 직접 교체 UI (프론트만) — 여기까지로도 AI 없이 앱 안 향상이 된다
3. 백엔드: `xpSpent` 받기 (끝남, `55b65ae17c` — Docker 빌드 확인, 실제 게임에서는 아직)
4. AI advisor 서비스 (끝남 — 실제 모델 호출은 키가 없어 확인 전)
5. AI 추천 탭 UI (끝남)

## 아직 정할 것

- 모델: Opus 5.5(기본 권장) / Sonnet 5.5 / Haiku 5.5. 비용은 서버 운영자가 낸다.
- API 키를 어디에 두나 (Mac mini 배포 스택의 환경 변수).
- 추천과 "이렇게 쓰세요"를 적용 뒤에도 남길까 (예: 카드 툴팁). 남기려면 백엔드 저장이 필요하다.
- "가용 카드"에 보유 확장 필터가 필요한가. 지금 앱에는 사용자 보유 카드 정보가 없다.
- 캠페인 덱을 `slots`로 바꿀 때 무작위 약점(`01000`)과 시나리오 중 얻은 카드(스토리 자산 등)를 어떻게 다룰지 확인 필요.

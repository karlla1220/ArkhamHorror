# Arkham Horror: The Card Game – Digital Edition UI Reference

브랜치 `frontend-ux-redesign`에서 프론트엔드 UI/UX 리디자인을 계획하기 위해 수집한 공식 디지털 에디션 레퍼런스 자료입니다.

## 출처
- **Steam 상점 페이지**: https://store.steampowered.com/app/5285870/Arkham_Horror_The_Card_Game/
- **공식 발표 트레일러 (YouTube)**: https://youtu.be/LJ8OyPrWlV4

---

## 폴더 구성

### 1. `steam/` — Steam 상점 페이지 공식 스크린샷 & 메타데이터
- `header.jpg` — 상점 헤더 배너
- `screenshot_01.jpg` — 적 스폰/리빌 포커스 모달, 우측 페이즈 타임라인 & `Agenda Effect - Reveal` / `Reaction` 스택, 좌측 조사자 HUD & 슬롯 아이콘, 좌하단 기본 행동 버튼 (`Investigate / Move / Draw / Resource / End Turn`), 손패 부채꼴 배치
- `screenshot_02.jpg` — 조사자 파티 및 적 연결 연출 화면
- `screenshot_03.jpg` — 덱 빌딩 UI (좌측 필터 / 중앙 카드 풀 / 우측 슬롯별 탭 덱 리스트)
- `screenshot_04.jpg` — 장소 공개(Reveal) 포커스 모달 (좌측 대형 장소 아트 + 우측 양피지 룰 텍스트 + `Continue` 버튼 + 우상단 최소화 버튼)
- `screenshot_05.jpg` — 능력 테스트 결과 화면 (좌측 원인 카드 + 우측 양피지 `FINAL SKILL vs DIFFICULTY` + 혼돈 토큰 + 판정 스탬프 `FAILURE` + 수정치 내역 + `Continue`)
- `appdetails.json` — Steam Store API 원본 메타데이터

### 2. `steam/extras/` & `steam/extras_frames/` — 상점 설명 영역 이미지/애니메이션 클립 & 추출 프레임
상점 페이지 "About This Game" 설명 영역의 섹션 배너(`.webp`), 포스터(`.poster.avif`), 애니메이션 클립(`.mp4`), 그리고 각 클립에서 추출한 정지 프레임(`extras_frames/*.jpg`):

| 섹션 | 파일 접두사 | 주요 UI 참고 포인트 |
|---|---|---|
| Intro / Gameplay | `01_` / `03_` | 좌하단 액션 커맨드 바 (`Investigate`, `Fight`, `Move`, `Draw`, `Resource`, 강조된 `Engage`, 시나리오 행동 `Out of this World`, `End Zoey's Turn`), 장소 위 조사자 포트레이트 + 적 썸네일, 손패에서 무기 플레이 시 좌측 슬롯 아이콘(탄약 `3`) 반영 |
| Deep Roleplaying | `04_` / `05_` / `07_` | 카드 상세/업그레이드/약점 비교 UI |
| Expressive Deckbuilding | `08_` / `09_` / `11_` | 슬롯 탭 기반 덱 빌딩 UI |
| A Horror Campaign That Remembers | `12_` / `13_` / `15_` | 적 공격 시 **피해/공포 할당 전용 모달** (`Hunting Horror attacks Rex Murphy`, `1 Damage and 1 Horror`, 조사자/자산 소크 선택 후 `Confirm`) 및 패배/트라우마 연출 |
| For Game Night (Co-op) | `16_` / `17_` / `19_` | 멀티플레이어 전투 테스트 결과 모달 (`Fight with .45 Automatic`, 좌하단 위협영역 미니 적 카드, 좌측 상단 무기 슬롯 탄약 표시) |
| Authentic Arkham | `20_` / `21_` / `23_` | 조우 카드 공개 → 의지 테스트(`YOUR SKILL vs DIFFICULTY`) → 손패에서 커밋 가능한 카드만 발광 → `Draw Token` → `SUCCESS` |

### 3. `video/` — YouTube 트레일러 주요 프레임 (`t_01s.jpg` ~ `t_48s.jpg`)
56초 공식 발표 트레일러에서 1초 단위로 추출 후 중복/암전 프레임을 제거한 45장의 스크린샷입니다.

**핵심 UI 참고 프레임:**
- `t_21s.jpg` — **행동 선택 분기 모달 (`Fight: Combat Test`)**: 대상 적 카드 + 사용 가능한 공격 수단 목록(`Fight with Baseball Bat (4 vs 4, Deal 2)` vs `Basic Fight (2 vs 4, Deal 1)`)을 비용/예상 데미지와 함께 명확히 제시
- `t_31s.jpg` — **장소 그래프 & 적/조사자 썸네일**: 8개 장소 카드와 연결선, Miskatonic University 장소 위에 조사자 포트레이트와 적 썸네일이 함께 표시되어 교전/위치 상황을 한눈에 파악 가능
- `t_32s.jpg` — **장소 공개 모달**: Miskatonic University 공개 시 좌측 대형 카드 + 우측 양피지 설명 + `Continue`
- `t_33s.jpg` — **조사 테스트 커밋 단계**: Graveyard 조사 테스트, 커밋 가능한 손패 카드 하이라이트
- `t_34s.jpg`, `t_35s.jpg` — **동료 지원 테스트 (`Support the Test`) & `SWITCH PLAYER`**: 같은 장소의 동료(Jim Culver)가 Rex Murphy의 전투 테스트에 카드를 커밋하기 위해 우상단 `SWITCH PLAYER`로 전환하는 UI

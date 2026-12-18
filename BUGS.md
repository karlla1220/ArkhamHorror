# 수정할 버그

발견했지만 아직 고치지 않은 버그. 고치면 이 파일에서 지운다.

## Backend

### Yithian Observer: 손이 빈 조사자를 공격해도 +1 피해 / +1 공포가 붙지 않음
- 카드 `01177`, `backend/arkham-api/library/Arkham/Enemy/Cards/NightOfTheZealot/AgentsOfYogSothoth/YithianObserver.hs`
- 강제 능력("공격할 때: 손이 비었으면 이 공격은 피해 +1, 공포 +1")이 `thisSkillTestModifiers`로 걸려 있어, 판정 밖의 공격(기회 공격, 적 단계 공격)에는 적용되지 않는다.
- 재현 (2026-12-18): e2e 픽스처 `gathering-3p`에서 Roland 손을 모두 버리고 Yithian Observer와 교전, 자원 획득으로 기회 공격 → 할당 질문이 `Assign 1 damage and 1 horror` (기대값 2 / 2).
- 고칠 방향: 같은 수정을 `enemyAttackModifiers`로 (Pursuing Motorcar, Nassor와 같은 방식).
- 범위: 백엔드 변경이라 사용자 요청이 있을 때만.

## Frontend (`t3/enemy-attack-defeat-effects`)

### Investigator.vue: `:deep(span)` → `> span`
- 맵 초상화에 피격 FX 상자를 넣으면서 `.portrait-container :deep(span)`을 `> span`으로 바꿨다.
- `.no-free-abilities` 안의 `span.fast-icon`이 업스트림의 높이(0.87rem)와 z-index를 잃는다.
- 고칠 방향: 원래 규칙으로 되돌리고, PlaybackFx 안에서 `<span>`을 쓰지 않는다.

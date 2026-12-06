# TrueNAS에 포크 기반 Custom App으로 올리기

Dockerfile도 자체 이미지도 쓰지 않습니다. `docker-compose.yml` 하나에 다음 서비스가 들어 있습니다.

| 서비스 | 하는 일 |
|---|---|
| `init` (1회성) | 첫 실행 때 DB 비밀번호와 JWT 서명 키를 랜덤으로 만들어 `secrets` 볼륨에 둡니다. 이후 실행은 같은 값을 그대로 씁니다. |
| `db` | Postgres 14 |
| `build-frontend` (1회성) | 포크를 GitHub에서 받아 프론트를 빌드하고 `dist` 볼륨에 게시합니다. 빌드 과정은 업스트림 이미지와 같습니다(slim-cards → vite build → precompress). |
| `fetch-images` (1회성) | 포크의 `scripts/fetch-assets.sh`로 카드 이미지를 `IMG_DIR`에 받습니다. 이미 있는 파일은 건너뛰고 없거나 바뀐 것만 받습니다. |
| `migrate` (1회성) | DB가 비어 있으면 `setup.sql`을 넣고, 이어서 포크의 migration을 적용합니다. |
| `web` | 업스트림 이미지(백엔드와 nginx)입니다. 이미지 안의 프론트 대신 `dist` 볼륨을 서빙하고, 카드 이미지는 `IMG_DIR`에서 가져옵니다. |

**서빙 브랜치는 포크의 `main` 하나입니다.** 화면에 나와야 할 것은 프론트 수정이든 번역이든 모두 `main`에 들어갑니다. 번역 쪽은 번역 브랜치를 `main`에 병합해서 push합니다.
이 앱은 병합하지 않습니다. 실행할 때마다 `origin/main` 최신을 받아 그대로 빌드할 뿐입니다. 그래서 `main`에 올라간 다음 앱을 다시 실행하면 업데이트가 끝납니다.

## 1. 준비 (NAS 셸)

이미지를 둘 dataset 폴더만 하나 만들어 두면 됩니다. 예: `/mnt/pool/apps/arkham/img`.
이미지는 `fetch-images`가 알아서 받고, 커스텀 카드 아트용 `img/custom` 권한(uid 1000)도 알아서 맞춥니다.

- 첫 실행 때 `en` 기준 약 2.3GB(파일 약 2만 1천 개)를 받습니다. 측정해 보니 약 30분이 걸렸습니다.
  사이트는 그동안에도 먼저 뜨지만, 3000번 포트의 nginx는 `/img`를 CDN으로 넘겨 주지 않습니다. 그래서 아직 받지 못한 카드 그림은 다운로드가 끝날 때까지 깨져 보입니다.
  (TrueNAS는 앱 시작에 20분 제한이 있어서, `web`이 다운로드를 기다리게 하면 설치가 실패합니다.)
- 이후 실행에서는 S3 목록과 대조해 새로 생긴 파일만 받습니다.
- 몇 개가 실패해도 사이트는 뜹니다. 실패한 파일은 다음 실행 때 다시 받습니다.
- WSL에 이미 받아 둔 이미지가 있으면 먼저 rsync로 넣어 둬도 됩니다. 그러면 남은 차이만 받습니다.
  `rsync -a ~/arkham-horror/frontend/public/img/ root@NAS:/mnt/pool/apps/arkham/img/`
- 이미지를 NAS에 두지 않고 CDN을 쓰려면 `FETCH_IMAGES`를 `none`으로, `VITE_ASSET_HOST`를 `https://assets.arkhamhorror.app`으로 바꿉니다.

## 2. 설치 (Apps → Discover Apps → ⋮ → Install via YAML)

`docker-compose.yml` 내용을 그대로 붙여 넣습니다.
TrueNAS YAML 설치에는 `.env`가 없습니다. 아래 값은 `${...:-기본값}`의 **기본값 부분을 직접 고쳐** 넣습니다.
비밀번호와 JWT 키는 넣을 필요가 없습니다(`init`이 만듭니다).

| 값 | 넣을 것 |
|---|---|
| `IMG_DIR` | `/mnt/pool/apps/arkham/img` (없으면 만들어집니다) |
| `WEB_PORT` | 기본 3000. NAS에서 이미 쓰는 포트면 바꿉니다. |
| `FETCH_IMAGES` | 받을 이미지 묶음. 기본 `en`(영어/공통, 약 2.3GB). `all`(약 2.9GB), `cards`, `none`(받지 않음) 중 선택. 한국어 카드 이미지는 업스트림에 없습니다. |
| `FORK_REF` | 빌드할 브랜치. 기본 `main`(서빙 브랜치). 다른 브랜치를 넣으면 그 브랜치를 그대로 빌드해 미리 볼 수 있습니다. |
| `PGDATA` | 기본은 named volume입니다. dataset에 두려면 경로(예: `/mnt/pool/apps/arkham/pgdata`)를 넣습니다. 소유자는 `db`가 알아서 맞춥니다. |

첫 실행은 사이트가 뜨기까지 약 3분, 이미지 다운로드가 끝나기까지 약 30분이 걸립니다(측정값). 이후 재시작은 약 1분 40초입니다(프론트 빌드 약 1분 반, 이미지 대조 9초).
진행 상황은 앱의 `fetch-images` 로그에서 볼 수 있습니다.
`http://NAS:3000/build.txt`에서 지금 서빙 중인 브랜치와 커밋을 볼 수 있습니다.

## 3. 업데이트

- **번역/프론트**: 변경이 포크의 `main`에 push된 뒤, 앱을 **Stop → Start**(또는 Restart)합니다.
  그러면 `origin/main` 최신을 받아 다시 빌드합니다. 빌드가 끝나면 브라우저를 새로고침합니다.
  `web`은 빌드 중에도 계속 떠 있고, 새 파일은 마지막에 한 번에 바뀝니다.
- **백엔드(업스트림)**: 순서가 중요합니다.
  1. 포크의 `main`에 `upstream/main`을 병합하고 push합니다.
  2. `WEB_IMAGE`의 digest를 새 이미지로 바꿉니다(`docker pull halogenandtoast/arkham-horror:latest` 후 `docker image inspect --format '{{json .RepoDigests}}'`).
  3. 앱을 다시 시작합니다. 같은 실행에서 migration이 먼저 적용됩니다.

  백엔드만 앞서가면 지난번처럼 DB 테이블이 없어 게임이 멈춥니다.

## 4. (선택) WSL의 기존 DB 옮기기

WSL 쪽에서 덤프합니다.

```sh
cd ~/arkham-horror && docker compose exec -T db pg_dump -U arkham_pg_user arkham-horror-backend | gzip > arkham.sql.gz
```

NAS에서는 앱을 한 번 실행해 빈 스키마가 생긴 뒤, `web`을 멈추고 다음을 실행합니다. 컨테이너 이름은 `docker ps`로 확인합니다.

```sh
DB=ix-arkham-db-1
docker exec -i $DB psql -U arkham_pg_user -d arkham-horror-backend -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;'
gunzip -c arkham.sql.gz | docker exec -i $DB psql -q -U arkham_pg_user -d arkham-horror-backend
```

그다음 앱을 다시 시작합니다. 덤프 이후에 생긴 migration은 `migrate`가 채웁니다.

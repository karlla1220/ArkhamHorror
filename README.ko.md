# 아컴 호러 LCG: 새로 꾸민 게임판

[English](./README.md) · **한국어**

halogenandtoast가 만든 웹판 *아컴 호러: 카드 게임*의 비공식 포크입니다. 규칙 엔진과 카드
구현은 원작자의 작업입니다. 이 포크는 주로 게임 화면을 새로 만들고 한국어 번역을
고쳤습니다.

이 저장소는 더 갱신하지 않습니다(2026년 12월). 아래 방법으로 자기 컴퓨터에서 빌드해 즐길 수는
있습니다.

![PC에서 본 게임판](./docs/img/fork-desktop.jpg)

<img src="./docs/img/fork-phone.jpg" alt="폰에서 적과 싸울 방법을 고르는 화면" width="300">

## 무엇이 다른가

* 게임판과 선택 화면을 새로 만들었습니다. PC와 폰이 같은 규칙으로 움직입니다. 카드, 적, 장소를
  누르면 그것으로 할 수 있는 일이 나옵니다.
* 공격, 피해, 처치를 장면과 소리로 보여 줍니다.
* 적을 먼저 고르고 무기를 고를 수 있습니다.
* 앱 안에서 덱을 향상할 수 있고, 드는 경험치를 계산해 줍니다.
* 자꾸 물어보는 카드의 격발을 끌 수 있습니다.
* 다른 플레이어가 무엇을 가리키는지 보입니다.
* 한국어 카드 3,972장의 글을 고치거나 새로 옮겼습니다
  ([`ko.json`](./frontend/translation-overrides/ko.json)).

AI의 덱 향상 추천과 나레이션 음성은 따로 켜는 기능이고, 직접 준비한 API 키나 음성 서버가
필요합니다. [`ko/tts-and-ai.md`](./ko/tts-and-ai.md)에 켜는 법이 있습니다.

캠페인, 시나리오, 홈브루 콘텐츠는 원작과 같습니다.
[원작 README](./docs/README.upstream.md#finished-content)(영어)를 보세요.

<a id="run-it-with-docker"></a>

## Docker로 실행하기

필요한 것:

* Docker, Compose 2.24.4 이상, buildx (Docker Desktop에는 둘 다 들어 있습니다)
* Docker가 쓸 메모리 16GB 정도. Haskell 백엔드 전체를 직접 컴파일하므로 첫 빌드는 오래
  걸립니다
* 넉넉한 디스크. 소스 약 0.5GB, 카드 그림 약 2.8GB이고 빌드에는 훨씬 더 듭니다(시험한
  환경의 Docker 디스크는 120GB입니다)

실행:

```
git clone --depth 1 https://github.com/karlla1220/ArkhamHorror.git
cd ArkhamHorror
./selfhost/install.sh
```

`READY`가 나오면 http://localhost:3000 을 열고 계정을 만듭니다. 자기 서버에만 있는
계정입니다.

중간에 실패하면 다시 실행하세요. 끝난 곳부터 이어 가고, 비밀번호와 게임은 그대로 둡니다.
Apple silicon Mac에서 시험했고 x86-64 PC에서는 시험하지 못했습니다. 윈도우에서는 WSL 안에서
실행하세요. 이것도 시험하지 못했습니다.

| 하려는 일 | 명령 |
| --- | --- |
| 다른 포트 쓰기 | `./selfhost/install.sh --port 8000` |
| 끄기, 켜기 | `docker compose stop`, `docker compose up -d` |
| 지우기 (게임은 남김) | `docker compose down` |
| 지우기 (**게임까지 모두 삭제**) | `docker compose down -v` |

이 포트에 접속할 수 있는 사람은 누구나 가입할 수 있습니다. 인터넷에 열기 전에 생각해 보세요.

**한국어.** 앱 설정에서 한국어를 고릅니다. 스크립트가 빌드할 때마다 `ko.json`을 적용하므로,
그 파일을 고쳤다면 스크립트를 다시 실행하면 됩니다. 한국어 카드 **그림**은 들어 있지 않습니다.
글은 한국어로, 카드 그림은 영어로 나옵니다.

### 에이전트에게 맡기기

터미널이 없거나 `--yes`를 주면 아무것도 묻지 않습니다.

```
./selfhost/install.sh --check                  # 모자란 것만 알려 줌. 아무것도 바꾸지 않음
./selfhost/install.sh --yes --images en        # 그림을 받지 않으려면 --images none
```

* 백그라운드로 실행하세요. 첫 빌드는 보통의 명령 시간 제한보다 오래 걸립니다. 중간에 끊겨도
  다시 실행하면 됩니다.
* 단계마다 `==> `로 시작하는 줄이 나오고, 마지막 줄은 `READY <주소>`입니다.
* 종료 코드: `0` 완료, `1` 단계 실패, `2` 잘못된 인자, `3` 모자란 것이 있거나 포트가 이미
  쓰임(빌드하지 않음).

모든 옵션은 `./selfhost/install.sh --help`에 있습니다.

<a id="local-dev"></a>

## 개발 서버

코드를 고치려면 Docker 대신 소스에서 바로 서버를 띄웁니다.

```
./scripts/setup --check     # 모자란 것 확인: GHC, Stack, Node, Postgres
./scripts/setup             # 설치하고 DB를 만들고 빌드
./scripts/boot              # API는 :3002, 게임은 http://localhost:8080
```

macOS에서는 먼저 새 bash가 필요합니다(`brew install bash`). 카드 그림은 따로 받습니다.
`./scripts/fetch-assets.sh en`이고 `aws` CLI가 있어야 합니다. 나머지는
[원작 README](./docs/README.upstream.md#local-dev)(영어)에 있습니다. 새로 만든 게임판은
`frontend/src/arkham/ux/`에 있습니다.

## 다른 문서

* [원작 README](./docs/README.upstream.md): 콘텐츠, 개발, 데이터베이스, 테스트 (영어)
* [홈브루 콘텐츠 만들기](./docs/homebrew.md) (영어)
* [`ko/`](./ko/README.md): 이 포크의 서버를 운영하는 메모

루트의 `install.sh`와 `upgrade.sh`, 그리고 `docs/install/`은 원작의 것이라 이 포크를 설치하지
않습니다.

## 저작권 고지

이 앱에 나오는 [Arkham Horror: The Card Game™][arkham]의 글과 그림 정보는 © Fantasy Flight Games 2024입니다. 이 앱은 팬 프로젝트이며, Fantasy Flight Games가 제작, 보증, 지원하지 않고 제휴 관계도 없습니다.

모든 그림과 일러스트는 각 창작자의 지식 재산입니다. 모든 Arkham Horror: The Card Game™ 이미지와 그래픽의 저작권은 Fantasy Flight Games에 있습니다.

이 저장소에는 라이선스 파일이 없습니다.

[arkham]: https://www.fantasyflightgames.com/en/products/arkham-horror-the-card-game/

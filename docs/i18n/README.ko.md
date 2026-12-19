<a name="pi-native"></a>

# pi-native

<img src="../../docs/assets/pi-native-mark.svg" alt="pi-native 톱니와 pi 로고" width="96">

[![stars](https://img.shields.io/github/stars/nurmdrafi/pi-native?label=stars&logo=github&logoColor=white&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/stargazers)
[![CI](https://img.shields.io/github/actions/workflow/status/nurmdrafi/pi-native/ci.yml?label=CI&logo=githubactions&logoColor=2088FF&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/actions/workflows/ci.yml)
[![release](https://img.shields.io/github/v/release/nurmdrafi/pi-native?logo=github&logoColor=white&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/releases)
[![tests](https://img.shields.io/badge/tests-6822-2ea44f?logo=github&logoColor=ffffff&labelColor=181717&style=flat-square)](../../tests/)
[![last commit](https://img.shields.io/github/last-commit/nurmdrafi/pi-native?label=last%20commit&logo=github&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/commits)
[![license](https://img.shields.io/badge/license-MIT-3DA639?logo=opensourceinitiative&logoColor=3DA639&labelColor=24292f&style=flat-square)](../../LICENSE)
[![pi coding agent](https://img.shields.io/badge/pi-coding_agent-000000?logo=github&logoColor=ffffff&labelColor=24292f&style=flat-square)](https://github.com/earendil-works/pi/tree/main/packages/coding-agent)
[![node](https://img.shields.io/badge/node-%E2%A5%BC%2022.19%20%C2%B7%20.nvmrc%2024-5FA04E?logo=nodedotjs&logoColor=5FA04E&labelColor=24292f&style=flat-square)](#quick-start)
[![macOS](https://img.shields.io/badge/macOS-000000?logo=apple&logoColor=ffffff&labelColor=24292f&style=flat-square)](../../rules/portability.md)
[![Linux](https://img.shields.io/badge/Linux-FCC624?logo=linux&logoColor=FCC624&labelColor=24292f&style=flat-square)](../../rules/portability.md)
[![rust](https://img.shields.io/badge/rust-default-000000?logo=rust&logoColor=ffffff&labelColor=24292f&style=flat-square)](#quick-start)
[![XERJ Corpus Hub contributor](https://hub.xerj.org/contributors/nurmdrafi/badge.svg)](https://hub.xerj.org/contributors/nurmdrafi)
[![Rex](https://img.shields.io/badge/Rex-optional-555?labelColor=24292f&style=flat-square)](../../docs/subagents.md)
[![contributors](https://img.shields.io/github/contributors/nurmdrafi/pi-native?style=flat-square)](https://github.com/nurmdrafi/pi-native/graphs/contributors)
[![skills](https://img.shields.io/badge/skills-manual-8CA1AF?logo=readthedocs&logoColor=8CA1AF&labelColor=24292f&style=flat-square)](../../docs/skills.md)
![Harness engineering: Codex](../../docs/assets/codex-harness-badge.svg)
[![issues](https://img.shields.io/github/issues/nurmdrafi/pi-native?label=issues&logo=github&logoColor=white&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/issues)
[![extensions](https://img.shields.io/badge/extensions-ts-555?labelColor=24292f&style=flat-square)](../../extensions/README.md)

[English](../../README.md#pi-native) · [বাংলা](README.bn.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · **한국어** · [Français](README.fr.md) · [Español](README.es.md)

CI 및 릴리스 배지는 각각 저장소의 기본 브랜치와 최신 공개 릴리스를 가리킵니다。

**Pi를 유지하고 빌드와 테스트 출력을 모델에 덜 보냅니다.** pi-native는 공식 [Pi 코딩 에이전트](https://github.com/earendil-works/pi)에서 실행되며 세션, 제공자, 스킬을 유지합니다. Superbash는 짧은 미리 보기와 종료 상태를 반환합니다. 전체 출력을 저장했다면 명령을 다시 실행하지 않고 참조로 누락된 줄을 복구할 수 있습니다.

[오프라인 검색 테스트](#first-task)에서 Superbash는 3,148바이트 결과 중 약 800바이트를 반환하고 전체 출력을 복구용으로 보관했습니다.

<a href="#quick-start"><picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/benchmarks/benchmark-intro-mobile.svg">
  <img src="../../docs/assets/benchmarks/benchmark-intro.svg" width="680" alt="pi-native 사용: 새 설정과 기존 Pi. 한 대응 실행에서 미캐시 입력 토큰 30.5% 감소, 통과당 추정 비용 12.5% 감소, 관찰 중앙값 12.72 s 대 13.14 s.">
</picture></a>

[Microsoft FreeHand](https://github.com/microsoft/FreeHand)와 대응한 GPT-6-Luna Low 시험에서 둘 다 24/24를 통과했습니다. pi-native는 총 입력 및 출력 토큰을 더 많이 사용했고 속도 우위는 확인되지 않았습니다. [차트와 조건 보기](#benchmarks).

[빠른 시작](#quick-start) · [기능](#features) · [벤치마크](#benchmarks) · [아키텍처](#architecture) · [참조](#reference)

<a name="quick-start"></a>

## <img src="https://api.iconify.design/withicons-anime/rocket.svg" height="18" alt="" /> 빠른 시작

<a name="fresh-checkout"></a>

### <img src="https://api.iconify.design/withicons-anime/rocket.svg" height="18" alt="" /> 새 체크아웃

**`~/.pi/agent`이 없으면 여기서 시작하세요.** macOS 또는 Linux에서 아래 블록을 복사해 고정된 [공개 Superbash 미리 보기](https://github.com/nurmdrafi/pi-native/commit/d1f6af4b091b685c3ee25c1f96978d2f36c1dcdf)를 받고 사전 조건을 확인합니다. 디렉터리가 이미 있으면 중단합니다. 이 미리 보기는 영구 목표보다 이전 버전입니다. 태그가 붙은 릴리스는 [해당 README](https://github.com/nurmdrafi/pi-native/releases/latest)를 사용하세요. 가져오려면 Git과 macOS 또는 Linux 호스트가 필요합니다. 빌드에는 Node, Rust, C 빌드 도구와 Pi가 필요하며 아래에서 확인합니다. 아래 기능 설명은 이 README의 체크아웃에 해당합니다. 고정 미리 보기에는 영구 목표와 검색 복구 테스트 등 이후 기능이 없을 수 있습니다. Git이 고정 커밋을 가져오지 못하면 중단하고 가용성을 확인한 뒤 다른 리비전을 선택하세요. 다른 리비전은 기능이 다를 수 있습니다.

```sh
destination="$HOME/.pi/agent"
test ! -e "$destination" && git clone --no-checkout https://github.com/nurmdrafi/pi-native.git "$destination" &&
  git -C "$destination" checkout --detach d1f6af4b091b685c3ee25c1f96978d2f36c1dcdf &&
  sh "$destination/scripts/setup.sh" --check
```

사전 조건 확인 후 미리 보기를 빌드하세요. 누락된 사전 조건을 setup이 설치하도록 할 때만 `--install`을 사용하세요. sudo를 요청할 수 있습니다. 두 방식 모두 npm 의존성을 내려받고 체크아웃 내에서 `rg`과 `fd`를 빌드할 수 있습니다. 일반 setup도 누락된 `gh` 또는 `jq`에 패키지 관리자를 사용할 수 있습니다.

```sh
cd "$HOME/.pi/agent"
sh scripts/setup.sh
# To provision missing prerequisites instead: sh scripts/setup.sh --install
```

설정이 끝나면 설치를 확인하세요.

```sh
export PATH="$HOME/.pi/agent/bin:$PATH"
pidoc
```

`pidoc`에서 **FAIL** 행이 없어야 합니다. 다음으로 프로젝트에서 `pi`을 실행하세요. 로그인에는 `/login`, 모델 선택에는 `/model`을 사용하세요. 새 셸에서 `pidoc`을 쓰려면 셸 시작 파일에 PATH 내보내기를 추가하세요. setup 또는 `pidoc`이 실패를 보고하면 해당 행을 읽고 계속하기 전에 [설정 및 개발 가이드](../../docs/development.md#requirements)를 참조하세요.

<a name="existing-pi-installation"></a>

### <img src="https://api.iconify.design/withicons-anime/key.svg" height="18" alt="" /> 기존 Pi 설치

**프로필을 교체하지 않고 시험하기(로컬 macOS 프로토타입).** 프로토타입이 포함된 빌드된 pi-native 체크아웃에서 Node와 Pi SDK 의존성이 준비된 상태로 실행하세요.

```sh
sh scripts/try-pi-native.sh
```

통과는 임시 프로필이 Superbash를 로드하고 네트워크를 차단한 상태에서 스크립트 도구 한 턴을 검증했다는 뜻입니다. 프로토타입은 자격 증명을 복사하거나 Pi 설정을 편집하거나 패키지를 설치하거나 모델 제공자에 연결하지 않습니다. 종료 시 임시 프로필을 정리합니다. 고정 공개 미리 보기에 포함되지 않으며 새 머신 설치나 릴리스 설치 프로그램도 아닙니다.

기존 pi-native 체크아웃은 `git status`과 리비전을 확인한 뒤 평소 Git 절차로 갱신하세요. 일반 Pi 설치는 비공개 백업을 보관하고 별도 체크아웃에서 설정, 지침, 확장, 컬렉션을 검토한 뒤 조정하세요. Setup은 스크립트가 있는 체크아웃에서 빌드합니다. 기존 세션과 인증은 Pi 로컬 저장소에 남습니다. [머신 로컬 상태](../../docs/machine-local.md)를 참조하세요.

Pi 디렉터리를 바꾸지 않고 같은 공개 미리 보기를 살펴보려면 사용하지 않는 경로를 골라 다음을 실행하세요. 사전 조건을 확인하며 미리 보기를 활성화하거나 기존 설정에 합치지 않습니다.

```sh
preview="$HOME/pi-native-preview"
test ! -e "$preview" && git clone --no-checkout https://github.com/nurmdrafi/pi-native.git "$preview" &&
  git -C "$preview" checkout --detach d1f6af4b091b685c3ee25c1f96978d2f36c1dcdf &&
  sh "$preview/scripts/setup.sh" --check
```

변경 전에 미리 보기의 설정과 확장을 자신의 것과 함께 검토하세요. 이 가이드에는 자동 이전 명령이 없습니다.

위 설치 영향을 검토한 뒤 `sh "$preview/scripts/setup.sh"`을 실행해 별도 체크아웃을 빌드하세요. `--install` 없이도 setup은 시스템 패키지 관리자를 사용할 수 있습니다. 의존성과 네이티브 바이너리를 빌드한 뒤 기존 Pi 설정이나 로그인 없이 시작을 확인하세요.

```sh
mkdir -p "$preview/home" "$preview/project"
cd "$preview/project" &&
  printf '%s\n' '{"type":"get_state"}' | \
    HOME="$preview/home" PI_CODING_AGENT_DIR="$preview" PI_OFFLINE=1 \
    pi --agent-dir "$preview" --offline --no-session --mode rpc --no-approve
```

성공 응답에는 `"command":"get_state"`과 `"success":true`이 포함됩니다. 빈 홈에서 모델이 없다는 경고는 예상된 결과입니다. 이 오프라인 검사는 설치된 Pi 호스트와 기존 로컬 의존성 및 Superbash 바이너리로 실행했습니다. 네 네이티브 바이너리도 복사한 Cargo 캐시로 고정 소스에서 오프라인 빌드했습니다. 새로 빌드한 Superbash 직접 호출은 예상 텍스트와 종료 상태를 반환했습니다. 이 검사는 깨끗한 의존성 설치나 인증된 첫 작업을 검증하지 않습니다. 별도 미리 보기에서 제공자를 쓰려면 프로젝트에서 미리 보기 디렉터리를 선택해 Pi를 시작하세요.

```sh
preview="$HOME/pi-native-preview"
pi --agent-dir "$preview"
```

해당 세션에서 `/login`과 `/model`을 사용하세요. 인증과 기본 세션 저장소는 기존 Pi 디렉터리와 분리됩니다. Pi는 사용자 수준 스킬과 신뢰한 프로젝트 리소스를 여전히 찾을 수 있습니다. 이 대화 경로는 같은 의존성을 재사용하고 모델 설정 없이 오프라인으로 열렸습니다. 제공자를 통한 종단 간 검증은 하지 않았습니다.

`--check`은 머신을 변경하지 않고 사전 조건을 보고합니다. `--install`은 누락된 시스템 조건을 설치하고 패키지 관리자와 sudo를 사용할 수 있습니다. macOS는 작동하는 Command Line Tools가 필요합니다. Linux는 C 컴파일러, 링커, make가 필요합니다. Node 22.19 이상, npm, Rust 1.88 이상, Git, curl 및 확인 가능한 Pi 호스트가 필요합니다. Setup은 Superbash, pidx, Docheck을 빌드하고 호스트 Pi 패키지를 연결합니다. PCRE2를 지원하는 적절한 `rg`와 `fd`을 쓰거나 체크아웃 내 복사본을 준비합니다. 플랫폼 세부 사항은 [설정 및 개발](../../docs/development.md#requirements)을 참조하세요.

제공자에는 `/login`, 설정된 모델 선택에는 `/model`을 쓰세요. 저장소 설정은 중간 사고 수준의 `zai/glm-5.3`를 선택합니다. 계정에서 사용 가능한 제공자를 선택하세요. 자격 증명은 Pi 로컬 인증 저장소에 보관하세요. 프로젝트 신뢰는 기본적으로 묻습니다. 신뢰 전에 지침을 검토하세요. Pi는 한 번의 실행에 `--approve`과 `--no-approve`를 지원합니다.

예를 들어 격리된 미리 보기의 사전 조건 검사는 다음 출력으로 끝났습니다.

```text
== optional: Rex is unavailable on this host (needed only for subagents)
== setup prerequisites ready
```

필요하면 `~/.zshenv` 또는 `~/.bashrc`에 PATH 내보내기를 저장하세요. 정상적인 `pidoc` 실행은 FAIL 행이 없습니다. 명령 누락을 진단하기 전에 PCRE2, 셸 PATH, 선택적 Rex 지원 경고를 확인하세요.

<a name="first-task"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> 첫 작업

**로그인 전에 Superbash를 확인하세요.** 빌드한 pi-native 체크아웃에서 실행하세요.

```sh
./bin/superbash --command 'printf "%s\n" pi-native-ready' --timeout 5
```

JSON 결과에서 `pi-native-ready`을 찾고 `"exit_code":0`을 확인하세요. 네이티브 셸 도구 실행을 확인합니다. 제공자를 호출하지 않으며 모델이 도구를 쓸 수 있는지는 확인하지 않습니다. 바이너리가 없으면 해당 체크아웃 빌드를 마치세요.

**Pi로 시험하세요.** 테스트 명령을 아는 신뢰할 수 있는 프로젝트에서 선택한 설정의 `pi`을 시작하고 이 프롬프트를 써 보세요.

> 프로젝트에서 가장 작은 관련 테스트를 실행하고 명령과 종료 상태를 보고하세요.
> 실패하면 첫 실패 파일과 줄을 보고하세요. 아무것도 편집하지 마세요.

유용한 응답은 테스트 이름과 종료 상태를 제시합니다. 통과한 테스트에는 실패 파일이 없습니다. 관련 테스트가 없으면 결과를 지어내지 말고 없다고 말하도록 요청하세요.

출력이 미리 보기를 넘으면 저장된 출력 참조로 누락된 줄을 복구하세요. 테스트를 다시 실행할 필요가 없습니다.

해당 테스트가 있는 체크아웃에서 [검색 복구 테스트](../../benchmark/superbash-search-recovery.mjs)는 모델 없이 이 경로를 검사합니다. 고정 미리 보기에는 없습니다.

```sh
node benchmark/superbash-search-recovery.mjs
```

이 테스트에서 알려진 파일로 검색을 좁히면 두 번 대신 한 번 호출로 같은 한 건의 일치를 얻습니다. 발췌는 제공자 토큰이 아닌 반환 바이트를 보고합니다.

```json
{
  "focusedCase": {
    "broadThenPageBytes": 1398,
    "focusedBytes": 33,
    "broadThenPageCalls": 2,
    "focusedCalls": 1
  }
}
```

파일을 알면 집중 검색이 유효합니다. 모든 일치가 필요하면 저장된 출력을 페이지별로 읽으세요. 테스트는 완전한 복구를 검사하고 불완전한 검색의 0이 아닌 종료 상태를 보존합니다.

<a name="features"></a>

## <img src="https://api.iconify.design/withicons-anime/sparkles.svg" height="18" alt="" /> 기능

빌드와 테스트는 유용한 실패 정보가 몇 줄이어도 여러 페이지의 출력을 낼 수 있습니다. 변경에 가장 가까운 테스트를 Pi에 실행시키고 첫 실패를 보고하게 하세요. Superbash는 명령을 한 번 실행해 제한된 결과를 반환하고 전체 출력을 로컬에 저장할 수 있습니다. 로그 전체를 한꺼번에 대화로 보내지 않고 증거를 보관합니다. 세션 검색, 브라우저 도구, Rex 작업자는 필요할 때 로드할 수 있습니다.

<a name="available-tools"></a>

### <img src="https://api.iconify.design/withicons-anime/layers.svg" height="18" alt="" /> 사용 가능한 도구

Superbash는 모델에 기본으로 제공되는 도구입니다. 다른 도구는 세션 중 활성화할 수 있습니다. 터미널에서 명령을 쓸 수 있어도 도구 스키마는 아직 모델 문맥에 없을 수 있습니다.

이 체크아웃은 `settings.json`에서 SSE 전송을 선택하고 자동 압축을 끕니다. 제공자와 긴 세션에 맞게 기본값을 검토하세요.

[셸과 권한](#shell-and-permissions) · [기록, 목표와 인계](#history-goals-and-handoff) · [브라우저와 미디어](#browser-and-media) · [Rex 작업자](#rex-workers) · [명령 검색](#commands-and-session-ui) · [펫](#desktop-pet-controls) · [대시보드](#dashboard-and-private-usage)

<a name="shell-and-permissions"></a>

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> 셸과 권한

Superbash는 처음에 Rust 작업자를 시작하고 살아 있는 동안 재사용합니다. 작업자는 stdout과 stderr를 동시에 읽습니다. 큰 결과는 간단한 미리 보기와 함께 로컬에 저장할 수 있습니다. 제출 후 응답을 잃었다면 재시도 전에 명령의 영향을 확인하세요. 시간 초과와 취소는 셸 프로세스 그룹을 대상으로 합니다. [실행 가이드](../../docs/native/superbash.md)를 참조하세요.

`/extension on permission-gate`로 [권한 게이트](../../extensions/README.md#configuring-rules)를 켜고 `/permissions`로 규칙을 확인하세요. Pi 도구 호출을 검사하고 파괴적 작업 전에 확인을 요청할 수 있습니다. OS 샌드박스는 제공하지 않습니다.

<a name="history-goals-and-handoff"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> 기록, 목표와 인계

일치하는 기록 요청은 해당 턴에서 pidx를 활성화할 수 있습니다. `/pidx on`으로 유지하고 `/pidx status`로 모드를 확인하며 `/pidx off`로 자동 조회를 끄세요. 로컬 세션 로그를 조회하고 큰 발췌를 본문 대신 파일에 저장할 수 있습니다. 데이터 범위와 형식은 [pidx](../../docs/native/pidx.md)를 참조하세요.

`/goal set <objective>`은 세션 브랜치에 목표를 기록합니다. `/goal`은 대화 메뉴를 엽니다. 상태는 진행 상황, 기록된 사용량과 불완전한 합계를 표시합니다. 계속하면 제공자 호출이 추가될 수 있습니다. `/goal pause`로 일시 중지하고 `/goal resume`으로 재개하세요. `/goal clear`는 현재 브랜치에서 목표를 제거합니다. 중단과 제공자 오류는 검토를 위해 계속 실행을 일시 중지할 수 있습니다.

대화 모드에서 `/handoff <goal>`은 선택한 모델로 문맥 인계를 초안 작성합니다. 새 세션을 열기 전에 검토하고 편집하세요. 확장은 설정된 턴 한도에서 세션당 한 번 인계를 제안할 수 있습니다. 초안에는 프로젝트 문맥이 포함될 수 있습니다. [확장 동작](../../extensions/README.md#persistent-goals)을 참조하세요.

<a name="browser-and-media"></a>

### <img src="https://api.iconify.design/withicons-anime/sparkles.svg" height="18" alt="" /> 브라우저와 미디어

Chrome에서 `chrome://inspect/#remote-debugging`에 원격 디버깅을 켜세요. Chrome을 평소처럼 열고 요청 시 연결을 승인하세요. `/browser on`과 `/browser pages`를 사용하세요. 탭을 선택하고 권한을 확인하거나 `/browser grant <id>`으로 ID를 지정하세요. 선택만으로는 접근 권한이 생기지 않습니다. `/browser pause`는 새 호출을 멈추고 `/browser off`는 탭을 열어 둔 채 브리지를 해제합니다. 허용된 탭의 로그인된 콘텐츠에 접근할 수 있습니다. [브라우저 운영 가이드](../../extensions/chrome-devtools-mcp/SETUP.md)를 참조하세요.

루프백에서 실행 중인 앱은 `/browser verify http://localhost:3000`으로 프로젝트에 설치된 Playwright와 `routeWebSocket` 지원 Chromium(1.48+)을 사용해 데스크톱과 모바일 화면을 확인합니다. `/browser evidence http://localhost:3000`는 로컬 산출물을 저장합니다.

`/media on`은 로컬 이미지 뷰어를 필요할 때 로드하고 `/media off`은 모델용 도구를 숨깁니다. 독립 [미디어 미리 보기](../../docs/development.md#local-media-previews)는 Pi를 시작하지 않고 기존 이미지를 결합합니다.

<a name="rex-workers"></a>

### <img src="https://api.iconify.design/withicons-anime/users.svg" height="18" alt="" /> Rex 작업자

지원 호스트에 Rex를 별도로 설치하고 `rex new --help`을 확인하세요. `/subagents <agent> <task>`은 세션에서 작업자 생성을 활성화합니다. 각 작업자가 수정할 파일이나 디렉터리를 지정하세요. 겹치는 범위는 대기하고 분리된 범위는 동시에 실행할 수 있습니다. `/workers`로 결과를 확인하고 마지막 후속 작업 뒤 `/subagents off`으로 도구를 숨기세요.

역할 예산은 경과 시간, 턴, 보고된 비용을 제한할 수 있습니다. 제공된 reviewer와 다른 많은 역할은 `budget: none`을 선언합니다. 생성 전에 역할을 확인하세요. 보고되지 않은 사용량으로는 비용 한도를 강제할 수 없습니다. 재개한 작업자는 원래 한도를 유지하지 않습니다. 전체 지출은 부모 세션 책임입니다. 재개 실행과 부모가 종료된 자식의 추가 제한은 [Rex 가이드](../../extensions/subagents/README.md#budgets)에 있습니다. 쓰기를 위임하기 전에 [조정 규칙](../../docs/subagent-orchestration.md)을 검토하세요.

<a name="commands-and-session-ui"></a>

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> 명령과 세션 UI

`/extension list`으로 선택적 확장을 찾고 `/extension on NAME`로 현재 세션에 로드하세요. 명령이 있어도 모델용 도구가 활성화된 것은 아닙니다.

`/commands`은 설치된 명령을 검색하고 선택한 예를 입력창에 작성합니다. 제출 전에 초안을 검토하세요. `/context`은 로드된 지침, `/recall`는 커밋된 프로젝트 교훈, `/worktree list`은 로컬 Git 작업 트리를 표시합니다. `/web`는 검색 초안을 준비합니다. 읽기 전용 보고서는 방향키, Page Up 및 Page Down, 마우스 스크롤, 복사 **C**, 닫기 **Esc**를 지원합니다. 브라우저 탭 선택과 캡처에는 별도 확인이 있습니다.

<a name="desktop-pet-controls"></a>

### <img src="https://api.iconify.design/withicons-anime/sparkles.svg" height="18" alt="" /> 데스크톱 펫 제어

`/pets`은 동반자 선택기를 열고 `/pets NAME`은 직접 선택합니다. `/pets show`로 데스크톱 동반자를 여세요. macOS에서는 터미널 포커스를 빼앗지 않고 끌 수 있습니다. 왼쪽 클릭은 쓰다듬고 오른쪽은 먹이를 줍니다. `/pets pet`과 `/pets feed`로도 가능합니다. `/pets overlay`로 Rex 근처에 고정하고 `/pets detach`으로 분리하며 `/pets widget`은 터미널 버전, `/pets off`은 닫기입니다. 데스크톱 모드에는 Swift 명령줄 도구가 필요합니다. [펫 가이드](../../extensions/pet/README.md)를 참조하세요.

<a name="dashboard-and-private-usage"></a>

### <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> 대시보드와 비공개 사용량

`npm run dashboard:build`으로 대시보드를 한 번 빌드하고 `npm run dashboard`을 실행해 `http://127.0.0.1:8787`를 여세요. 로컬 세션 로그를 읽고 완료된 세션에 pidx를 사용합니다. 서버는 루프백에 바인딩됩니다. 세션, 실시간 활동, 작업자와 게이트 정보를 표시합니다. 사용량과 USD 비용은 제공자가 기록한 데이터에 달려 있습니다.

보고서에 프로젝트 경로와 세션 세부 정보가 포함될 수 있습니다. 포트, 로그 디렉터리 또는 비용 경고 변경은 [환경 설정](#configuration-and-refresh)을 참조하세요. 로컬 실패 장부는 `/extension on tool-errors`을 실행하세요. 원시 도구나 제공자 데이터 없이 `.cache/errors/`에 범주와 선택적 종료 코드를 기록합니다. 활성화 후 관찰한 실패만 기록합니다. 현재까지 새 세션을 집계하려면 실행하세요.

```sh
END="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
python3 scripts/pi-usage-audit/audit.py --end "$END" --fresh-only --summary-json
```

기간 선택과 비공개 출력 처리는 [사용량 감사 가이드](../../scripts/pi-usage-audit/README.md)를 참조하세요. 보고서와 함께 원시 대화록이나 자격 증명을 게시하지 마세요.

<a name="skills--subagents"></a>

### <img src="https://api.iconify.design/withicons-anime/users.svg" height="18" alt="" /> 스킬과 하위 에이전트

특정 작업에 `/skill:code-reviewer` 또는 `/skill:systematic-debugging` 같은 스킬을 사용하세요. [스킬 색인](../../docs/skills.md)에 목적이 나옵니다. [Rex 역할](../../docs/features.md#agent-roles)을 골라 예를 들어 `/subagents reviewer review the staged changes`에 파일 범위를 지정하세요. 사용 가능한 역할은 다음과 같으며 각각 도구나 자격 증명이 필요할 수 있습니다.

- 검토 및 검증: `reviewer`은 정확성, `architect-reviewer`은 구조, `security-reviewer`는 신뢰 경계, `verifier`은 수락 기준, `ui-verifier`는 Chrome에서 실행 중인 UI를 확인합니다.
- 구현: `worker`는 일반 변경, `frontend-engineer`은 프런트엔드, `auth-worker`은 인증, `map-engineer`은 지도, `rust-engineer`는 Rust를 담당합니다.
- 조사: `scout`은 코드를 파악하고 `build-diagnoser`은 빌드 실패를 진단하며 `researcher`는 웹 검색, `sentry-triage`은 Sentry 조사, `session-auditor`는 세션 기록 분석을 합니다.
- 계획 및 유지 관리: `product-manager`는 개요를 작성하고 `docs-optimizer`은 지침과 문서를 검토하며 `bench-runner`은 평가를 실행하고 `pi-mechanic`은 하네스를 다룹니다.

`/standup`, `/optimize-docs`, `/update-changelog` 같은 재사용 프롬프트는 [프롬프트 색인](../../docs/features.md#prompt-templates)을 참조하세요. 템플릿은 모델 턴을 시작할 수 있습니다.

스킬은 명시적으로 호출할 때 작업별 지침을 제공하므로 매 세션 본문을 로드할 필요가 없습니다. 실패 조사에는 `/skill:systematic-debugging`, 다이어그램에는 `/skill:archify`, 개발 문서에는 `/skill:documentation-writer`를 써 보세요. 일부 스킬에는 추가 도구나 자격 증명이 필요합니다. 전체 목록과 사전 조건은 [전체 카탈로그](../../docs/skills.md)를 참조하세요.

프롬프트 템플릿은 모델 턴을 시작합니다. `/critical-thinking`은 문제를 진단하고 `/optimize-docs`은 문서를 검토하며 `/standup`는 커밋을 요약하고 `/ticket`은 제품 티켓을 작성하며 `/update-changelog`는 변경 로그를 갱신합니다. `/issue`는 이슈를 처리하고 `/issue-orchestrator`은 이슈와 작업자를 조정하며 `/harness-watch`은 하네스 피드백을 조사합니다. `/commit-and-push`과 `/pr-merge-assist`는 Git 또는 GitHub 작업을 요청합니다. 외부 또는 Git 작업을 수락하기 전에 템플릿과 제안 작업을 검토하세요.

<a name="benchmarks"></a>

## <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> 벤치마크

자원 차트는 스크립트 실행을 사용합니다. 아래 대응 코딩 시험은 작업 결과, 시간, 추정 모델 비용을 측정합니다.

<a name="resource-use-across-13-published-harnesses"></a>

### <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> 공개된 하네스 13개의 자원 사용량

[KonghaYao의 자원 벤치마크](https://github.com/KonghaYao/harness-perf-benchmark#benchmark-results)는 로컬 스크립트 제공자와 프로세스 트리 샘플링을 사용합니다. 공개 행에는 여러 배치와 호스트가 포함됩니다. 아래는 2026년 12월 19일에 가져온 스냅샷으로 보고된 메모리 단위를 보존하고 별도 증거를 표시합니다. 공개 Pi 행은 기본 Pi입니다. 이 행들은 공개 조건에서 pi-native와 직접 비교되지 않았습니다. 프로젝트의 [실시간 차트](https://konghayao.github.io/harness-perf-benchmark/)는 다른 생성 데이터셋을 사용하므로 목록과 값이 이 README와 다를 수 있습니다.

<details>
<summary>자원 결과: 버전, CU, CPU 및 RSS (CU 오름차순)</summary>

| 하네스 | 버전 | CU | CPU 평균 / 피크 | RSS 평균 / 피크 (MiB) |
| --- | --- | ---: | ---: | ---: |
| [ccode](https://github.com/MoyaMryia/ccode) † | c8fb352 | 0.114 | 47.2% / 99.0% | 3.8 / 4.4 |
| [Pi](https://github.com/earendil-works/pi) | 0.85.1 | 1.271 | 65.5% / 128.8% | 186.2 / 234.4 |
| [Codex CLI](https://github.com/openai/codex) | 0.155.1 | 1.383 | 10.5% / 26.0% | 123.4 / 163.7 |
| [pi-native ‡](../../benchmark/runs/pi-native-resource-metrics-macos-2026-12-19.md) | SDK replay | 2.032 | — / 169.0% | — / 224.8 |
| [peri](https://github.com/KonghaYao/peri) | 3.17.0 | 2.102 | 32.6% / 43.7% | 54.7 / 71.7 |
| [Grok Build](https://x.ai/build) † | 1.0.41 | 2.357 | 26.9% / 63.8% | 96.7 / 102.6 |
| [Claude Code](https://github.com/anthropics/claude-code) | 2.1.277 | 2.828 | 71.8% / 122.4% | 310.9 / 351.0 |
| [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) | 0.1.5-rc.2 | 3.101 | 46.3% / 128.0% | 185.6 / 231.2 |
| [Cline](https://github.com/cline/cline) † | 3.0.62 | 3.397 | 23.3% / 138.4% | 443.5 / 706.1 |
| [Kimi Code](https://www.kimi.com/code) † | 2.0.0 | 4.364 | 63.5% / 176.8% | 491.9 / 603.6 |
| [Antigravity CLI](https://antigravity.google/) † | 1.2.7 | 4.593 | 173.4% / 213.0% | 208.6 / 225.1 |
| [OpenCode v2](https://github.com/anomalyco/opencode) † | 2.0.10 | 9.595 | 48.6% / 105.2% | 576.1 / 849.6 |
| [Hermes Agent](https://github.com/NousResearch/hermes-agent) † | 0.21.3 | 10.706 | 73.1% / 131.8% | 147.3 / 201.1 |
| [MiniMax Code](https://github.com/MiniMax-AI/minimax-code) | 0.4.12 | 31.995 | 98.1% / 177.8% | 617.6 / 892.0 |

</details>

<picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/benchmarks/resource-cohorts-mobile.svg">
  <img src="../../docs/assets/benchmarks/resource-cohorts.svg" width="900" alt="전체 점수, CPU 피크, RSS 피크를 오름차순으로 표시합니다. 청록색은 별도 pi-native 로컬 재생입니다. 직접 비교 순위가 아닙니다.">
</picture>

[좁은 화면용 차트 열기](../../docs/assets/benchmarks/resource-cohorts-mobile.svg)

출처는 응답당 약 4 KB인 직렬 100턴 스크립트 실행 세 번을 보고합니다. CPU는 코어당이며 RSS는 프로세스 트리를 포함합니다. CU는 CPU와 메모리 적분을 합친 베타 지표입니다. †는 별도 배치나 호스트입니다. ccode CPU 피크는 샘플링 산물입니다. [차트 소스 코드](https://github.com/KonghaYao/harness-perf-benchmark/blob/main/scripts/perf/gen-chart-data.ts#L379-L381)는 RSS 바이트를 1,048,576으로 나누므로 표에서 MB로 표시한 값을 차트에서는 MiB로 씁니다. ‡ 각 차트는 오름차순입니다. 청록색은 별도 로컬 실행이며 직접 비교 결과가 아닙니다.

별도 [pi-native SDK 재생](../../benchmark/runs/pi-native-resource-metrics-macos-2026-12-19.md)은 세 번의 100턴 시험에서 스크립트 응답 **300/300**을 통과했습니다. 중앙값은 경과 시간 **5.505 s**, 샘플 CPU 피크 **169.0%**(한 코어 = 100%), 피크 RSS **224.8 MiB**, **2.032 샘플 원시 CU**입니다. 로컬 원시 CU는 샘플 코어초와 GiB초 단위 RSS 적분을 보정 없이 더합니다. 호스트, 부하, 샘플링 방법이 공개 시험과 달라 로컬 측정이며 순위가 아닙니다.

공개 보고서는 OpenCode v1, [Qwen Code](https://github.com/QwenLM/qwen-code), [GitHub Copilot CLI](https://github.com/github/copilot-cli)를 통합으로 나열하지만 이 표에 자원 결과는 없습니다. [nwyin/pi-freehand](https://github.com/nwyin/pi-freehand) 또는 [Pi-Bolt](https://github.com/opensec-git/Pi-Bolt)의 대응 결과도 없습니다.

다른 코딩 에이전트는 [Aider](https://github.com/Aider-AI/aider)와 [mini-swe-agent](https://github.com/SWE-agent/mini-swe-agent)를 참조하세요. 이 링크는 pi-native와의 대응 시험을 뜻하지 않습니다.

<a name="matched-coding-run-pi-native-freehand-and-codex-cli"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> 대응 코딩 시험: pi-native, FreeHand 및 Codex CLI

12월 18일 대응 코딩 시험은 GPT-6-Luna 낮은 노력 설정으로 하네스마다 24회 실행했습니다. 모두 독립 검사를 통과했고 범위 위반은 감지되지 않았습니다. pi-native는 이전 설정을 사용했고 정확한 커밋은 기록되지 않았습니다.

<picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/benchmarks/harness-benchmark-mobile.svg">
  <img src="../../docs/assets/benchmarks/harness-benchmark.svg" width="768" alt="대응 시험에서 세 하네스 모두 24/24 통과했습니다. pi-native는 Microsoft FreeHand보다 미캐시 입력 토큰과 통과당 추정 비용이 낮았지만 총 입력은 많았습니다. 중앙값은 속도 우위를 입증하지 못했습니다.">
</picture>

세 가지 모두 통과 수가 같았습니다. 이 표본에서 pi-native의 통과당 추정 비용과 관찰된 중앙값이 가장 낮았습니다. 시간 순서만으로 반복 가능한 속도 우위를 입증하지는 않습니다.

pi-native와 Microsoft FreeHand의 중앙값 차이는 0.418 s였습니다. 작업 군집 구간은 −1.258에서 +1.629 s였습니다. Codex는 캐시 쓰기가 별도로 보고되지 않아 상한을 사용합니다. 가격은 API 환산 추정치이며 실제 청구액이 아닙니다.

**30.5%** 감소는 캐시되지 않은 입력에만 해당합니다. pi-native는 Microsoft FreeHand보다 **총 입력이 6.8% 많고** **출력이 7.2% 많았습니다**.

시험 세부 사항과 불확실성은 [대응 실행 보고서](../../benchmark/runs/freehand-vs-pi-compact-2026-12-18.md), 다른 실행은 [벤치마크 가이드](../../docs/benchmarks.md), 과거 비교는 [증거 보관소](../../docs/historical-evidence.md)를 참조하세요.

<a name="search-recovery-fixture"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> 검색 복구 테스트

두 경로 모두 같은 일치를 찾습니다. 대상 파일을 알면 집중 검색으로 추가 페이지 읽기를 피합니다. 차트는 반환 바이트이며 제공자 토큰이나 RTK 비교가 아닙니다.

<picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/benchmarks/search-recovery-mobile.svg">
  <img src="../../docs/assets/benchmarks/search-recovery.svg" width="680" alt="광범위 검색과 페이지 읽기는 두 호출에서 1,398바이트를 반환했습니다. 집중 검색은 같은 일치에 한 호출로 33바이트를 반환했습니다.">
</picture>

<a name="what-the-measurements-support"></a>

### <img src="https://api.iconify.design/withicons-anime/scale.svg" height="18" alt="" /> 측정으로 뒷받침되는 내용

| Claim | Evidence |
| --- | --- |
| Same pass rate as Microsoft FreeHand | 24/24 in each arm of one matched run. |
| Lower estimated cost per pass and fewer uncached tokens | 12.5% and 30.5% lower, respectively; total input and output were higher. |
| Faster than Microsoft FreeHand | Not established; the timing interval includes zero. |
| Lower resource use than stock Pi or equivalence to RTK | Not established; no matched stock Pi or command-by-command RTK run is shown here. |

<a name="local-checks-and-published-resource-measurements"></a>

### <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> 로컬 검사와 공개 자원 측정

[CLI 시작 및 자원 차트](../../docs/benchmarks.md#offline-startup-and-scripted-tasks)

로컬 도움말 검사는 조건당 20회 측정했고 세션이나 모델을 열지 않았습니다. 별도 읽기, 편집, 테스트 스크립트에서 Pi와 Claude Code 모두 27/27 통과했습니다. Pi는 프로세스당 약 439–443 ms, Claude는 약 149–150 ms였습니다. 전송과 도구가 달랐습니다. Claude의 프로세스 중앙값이 낮았고 Pi는 세 가지 모두 결과 바이트가 적었습니다. [Oh My Pi](https://github.com/can1357/oh-my-pi)는 별도 배치에서 15/15 통과했으나 Pi와의 시간 비교 승자를 정하지는 못합니다. 이전 편집 복구 시험에서 Pi는 출력을 적게 냈고 Oh My Pi는 인접 앵커 없이 Pi가 거부한 모호한 편집을 해결했습니다. 버전과 한도는 [점수표](../../benchmark/competitor-scorecard.md)를 참조하세요.

콜드 `--help`만 측정한 중앙값은 Oh My Pi 13.5 ms, Codex CLI 16.8 ms, Pi 146.4 ms입니다. 세션이나 Pi 확장을 열지 않아 코딩 작업 승자를 정하지 못합니다. 새 컴파일 캐시를 사용한 별도 시작 측정은 Pi 내장 도구 195.1 ms, 네이티브 래퍼 253.2 ms였습니다. 이 과거 래퍼는 현재 Superbash 프로필의 측정이 아닙니다.

`python3 scripts/render-harness-comparison.py`으로 벤치마크 차트를 재생성하세요. `python3 scripts/theme-doc-diagrams.py`로 아키텍처와 보관된 도표에 같은 테마를 적용하세요.

<a name="architecture"></a>

## <img src="https://api.iconify.design/withicons-anime/layers.svg" height="18" alt="" /> 아키텍처

저장소 설정은 Pi 내장 읽기, 쓰기, 편집 및 Bash 도구를 제거합니다. [Superbash 확장](../../extensions/superbash/index.ts)은 Pi 도구 인터페이스를 처리하고 실행을 [Rust 작업자](../../rust-tools/superbash/)에 위임합니다. 선택적 도구는 Chrome과 Rex 같은 별도 프로세스에 연결할 수 있습니다. 통합 계층은 [확장 목록](../../extensions/README.md), 구성 요소별 범위는 [테스트 색인](../../tests/README.md)을 참조하세요.

<picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/architecture/pi-native-mobile.svg">
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/assets/architecture/pi-native-dark.svg">
  <img src="../../docs/assets/architecture/pi-native-light.svg" width="700" alt="Pi는 Superbash 확장과 Rust 작업자를 통해 로컬 셸을 호출합니다. 결과는 미리 보기와 상태를 반환하고 저장 시 복구 파일을 제공합니다. 브라우저, pidx, Rex는 필요할 때 로드합니다.">
</picture>

- **Pi에 남는 역할.** Pi는 제공자 선택, 세션, 프로젝트 문맥을 계속 관리합니다. Superbash는 로컬 명령 실행 방식과 모델에 전달되는 출력량을 바꾸며 Pi의 모델 루프를 대체하지 않습니다.
- **출력이 잘린 경우.** Superbash는 종료 상태를 미리 보기와 분리합니다. 긴 빌드가 실패 줄을 가리고 복구 경로가 있다면 빌드를 다시 실행하지 말고 저장된 로그를 검색하거나 페이지별로 읽으세요. 미리 보기는 전체 로그가 아닙니다.
- **필요할 때 로드.** 설치된 확장이나 보이는 슬래시 명령이 도구 스키마의 모델 문맥 포함을 뜻하지 않습니다. `/extension list`로 확장을 보고 작업에 맞게 로드하세요. 선택적 도구는 로컬 셸을 샌드박스로 만들지 않습니다.

<a name="reference"></a>

## <img src="https://api.iconify.design/withicons-anime/book-open.svg" height="18" alt="" /> 참조

<a name="reusable-scripts"></a>

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> 재사용 스크립트

체크아웃에서 `npm run workflow -- help`, 다른 저장소에서 `node "$HOME/.pi/agent/scripts/workflow.mjs" help`을 사용하세요. 대화형 `/workflow`는 로컬 단축 명령을 제공합니다. 예를 들어 `/workflow review summary`은 작업 트리 개수를, `/workflow check whitespace`는 추적된 변경을 검사합니다. 제한된 패치 미리 보기는 줄을 생략할 수 있으므로 필요하면 범위 전체 Git diff를 검토하세요.

```sh
node scripts/workflow.mjs catalog
npm run release:prep -- summary v1.83.0 HEAD
node scripts/session-cost.mjs --help
```

저장소의 실제 릴리스 기준을 선택하세요. 릴리스 준비는 기록을 로컬에서 요약합니다. 인수, 출력 제한과 검증은 [재사용 스크립트](../../docs/workflows.md)를 참조하세요.

<a name="configuration-and-refresh"></a>

### <img src="https://api.iconify.design/withicons-anime/key.svg" height="18" alt="" /> 설정과 갱신

Husky의 merge 및 rewrite 훅은 필요할 때 `scripts/after-pull.sh`으로 의존성과 네이티브 빌드를 갱신합니다. 이미 최신인 pull 후에도 설정 복구가 필요하면 `sh scripts/after-pull.sh`을 직접 실행하세요. Self-heal은 선택 사항입니다. `/extension on self-heal`로 로드하고 셸 설정과 네이티브 링크 동기화 전에 확인하세요.

| 설정 | 효과 |
| --- | --- |
| `PI_CODING_AGENT_DIR` | Pi 에이전트 설정 디렉터리 |
| `SUPERBASH_BIN` | 격리 실행용 셸 바이너리 재정의 |
| `PI_PIDX_BIN`, `PI_PIDX_MAX_INLINE` | 인덱스 바이너리 선택 또는 인라인 출력 제한 |
| `PI_SUBAGENT_MAX_CONCURRENT` | 작업자 동시 실행 제한 |
| `PI_SUBAGENT_MAX_AUTO_RESUMES` | 일시적 작업자 재개 제한 |
| `HANDOFF_TURN_LIMIT` | 인계 제안의 턴 간격 |
| `PI_MANAGED_INSTALL_ROOT` | 호스트 패키지 연결 시 관리되는 Pi 릴리스 찾기 |
| `PI_DASH_PORT` | 대시보드 루프백 포트 |
| `PI_DASH_SESSIONS_DIR` | 대시보드가 인덱싱하는 세션 디렉터리 |
| `PI_DASH_SESSION_BUDGET` | 세션별 USD 경고 임계값, 0은 경고 비활성화 |

Pi는 `PI_SESSION_ID`, `PI_SESSION_FILE`, `PI_PROVIDER`, `PI_MODEL` 및 `PI_REASONING_LEVEL`로 세션 식별과 모델 정보를 셸에 전달합니다. [확장 가이드](../../extensions/README.md)에 추가 설정과 규칙 기본값이 있습니다.

<a name="how-you-can-help"></a>

### <img src="https://api.iconify.design/withicons-anime/handshake.svg" height="18" alt="" /> 기여 방법

플랫폼에서 오프라인 검사를 실행하고 `pidoc` 출력으로 설정 실패를 보고하거나 독립 정확성 검사를 갖춘 대응 벤치마크를 제안하세요. 문서와 스킬 수정도 환영합니다. [기여](../../CONTRIBUTING.md), [행동 강령](../../CODE_OF_CONDUCT.md), [보안 보고](../../SECURITY.md)를 참조하세요.

<a name="docs"></a>

### <img src="https://api.iconify.design/withicons-anime/book-open.svg" height="18" alt="" /> 문서

- [네이티브 도구](../../docs/native-tools.md) 및 [Superbash 실행](../../docs/native/superbash.md)
- [스킬](../../docs/skills.md), [에이전트 역할과 프롬프트](../../docs/features.md)
- [하위 에이전트 조정](../../docs/subagent-orchestration.md)
- [설계 규칙](../../rules/design-rules.md) 및 [하네스 공학 스킬](../../skills/harness-engineer/SKILL.md)
- [개발](../../docs/development.md), [확장 목록](../../extensions/README.md) 및 [변경 로그](../../CHANGELOG.md)
- [벤치마크 방법과 결과](../../docs/benchmarks.md)

<a name="verification"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> 검증

설치 검사는 [빠른 시작](#quick-start), 추론 없는 셸 출력 검사는 [첫 작업](#first-task)을 참조하세요. [오프라인 검증](../../benchmark/README.md)에 나머지 테스트가 있습니다.

<a name="development"></a>

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> 개발

```sh
npm run typecheck
npm run lint:agents
npm run doc:check
npm test
npm run dashboard:build
```

`npm run check`은 이 검사를 함께 실행합니다. `npm run doc:check`은 Docheck, 문맥 예산 검사와 프롬프트 감사를 실행합니다. Rust 변경에는 `cargo test --manifest-path rust-tools/Cargo.toml --locked`를 쓰세요. [개발 가이드](../../docs/development.md)는 작업 공간, Pi 업그레이드 사전 검사와 플랫폼 요건을 다룹니다. [기여](../../CONTRIBUTING.md)와 [MIT 라이선스](../../LICENSE)를 참조하세요.

<a name="license"></a>

### <img src="https://api.iconify.design/withicons-anime/scale.svg" height="18" alt="" /> 라이선스

[MIT](../../LICENSE) © nurmdrafi

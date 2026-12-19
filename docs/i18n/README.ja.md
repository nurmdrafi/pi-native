<a name="pi-native"></a>

# pi-native

<img src="../../docs/assets/pi-native-mark.svg" alt="pi-native の歯車と pi のマーク" width="96">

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

[English](../../README.md#pi-native) · [বাংলা](README.bn.md) · [简体中文](README.zh-CN.md) · **日本語** · [한국어](README.ko.md) · [Français](README.fr.md) · [Español](README.es.md)

CI とリリースのバッジは、それぞれリポジトリの既定ブランチと最新の公開リリースを示します。

**Pi を使い続け、ビルドやテストの出力をモデルに送りすぎない。** pi-native は公式の [Pi コーディングエージェント](https://github.com/earendil-works/pi) 上で動作し、セッション、プロバイダー、スキルを維持します。Superbash は短いプレビューと終了状態を返します。全出力が保存されていれば、コマンドを再実行せず参照から不足行を取得できます。

[オフライン検索テスト](#first-task)では、Superbash は 3,148 バイトの結果から約 800 バイトを返し、復元用に全出力を保持しました。

<a href="#quick-start"><picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/benchmarks/benchmark-intro-mobile.svg">
  <img src="../../docs/assets/benchmarks/benchmark-intro.svg" width="680" alt="pi-native を試す：新規設定と既存 Pi。対応実行では未キャッシュ入力トークンが 30.5% 少なく、合格当たり推定費用が 12.5% 低く、観測中央値は 12.72 s 対 13.14 s。">
</picture></a>

[Microsoft FreeHand](https://github.com/microsoft/FreeHand) との対応する GPT-6-Luna Low 試験では、両者とも 24/24 に合格しました。pi-native は総入力・出力トークンをより多く使用し、速度の優位性は確認されませんでした。[図と条件を見る](#benchmarks)。

[クイックスタート](#quick-start) · [機能](#features) · [ベンチマーク](#benchmarks) · [アーキテクチャ](#architecture) · [リファレンス](#reference)

<a name="quick-start"></a>

## <img src="https://api.iconify.design/withicons-anime/rocket.svg" height="18" alt="" /> クイックスタート

<a name="fresh-checkout"></a>

### <img src="https://api.iconify.design/withicons-anime/rocket.svg" height="18" alt="" /> 新規チェックアウト

**`~/.pi/agent` が存在しない場合はここから。** macOS または Linux で以下をコピーし、固定された[公開 Superbash プレビュー](https://github.com/nurmdrafi/pi-native/commit/d1f6af4b091b685c3ee25c1f96978d2f36c1dcdf)を取得して前提条件を確認します。ディレクトリが既にあれば停止します。このプレビューは永続目標より前のものです。タグ付きリリースには[その README](https://github.com/nurmdrafi/pi-native/releases/latest)を使ってください。取得には Git と macOS または Linux が必要です。ビルドには Node、Rust、C ビルドツール、Pi が必要で、詳細は以下の確認にあります。以下の機能説明はこの README のチェックアウトに対応します。固定プレビューには永続目標や検索復元テストなど後の機能がない場合があります。Git が固定コミットを取得できなければ停止し、利用可能か確認してから別のリビジョンを選んでください。別のリビジョンでは機能が異なる場合があります。

```sh
destination="$HOME/.pi/agent"
test ! -e "$destination" && git clone --no-checkout https://github.com/nurmdrafi/pi-native.git "$destination" &&
  git -C "$destination" checkout --detach d1f6af4b091b685c3ee25c1f96978d2f36c1dcdf &&
  sh "$destination/scripts/setup.sh" --check
```

前提条件の確認後にプレビューをビルドします。`--install` は不足する前提条件を setup に用意させたい場合のみ使ってください。sudo を求めることがあります。どちらも npm 依存関係を取得し、チェックアウト内で `rg` と `fd` をビルドできます。通常の setup でも不足する `gh` や `jq` にパッケージ管理を使う場合があります。

```sh
cd "$HOME/.pi/agent"
sh scripts/setup.sh
# To provision missing prerequisites instead: sh scripts/setup.sh --install
```

セットアップ成功後、インストールを確認します。

```sh
export PATH="$HOME/.pi/agent/bin:$PATH"
pidoc
```

`pidoc` に **FAIL** 行がないことを確認します。次にプロジェクトから `pi` を実行します。ログインには `/login`、モデル選択には `/model` を使います。新しいシェルでも `pidoc` を使うには PATH の export を起動ファイルに追加します。setup または `pidoc` が失敗を報告したら、その行を読み、続行前に[セットアップと開発ガイド](../../docs/development.md#requirements)を参照してください。

<a name="existing-pi-installation"></a>

### <img src="https://api.iconify.design/withicons-anime/key.svg" height="18" alt="" /> 既存の Pi インストール

**プロファイルを置き換えずに試す（ローカル macOS プロトタイプ）。** プロトタイプを含むビルド済み pi-native で、Node と Pi SDK の依存関係が利用可能な状態で実行します。

```sh
sh scripts/try-pi-native.sh
```

成功は、一時プロファイルが Superbash を読み込み、ネットワークを拒否した状態でスクリプト化されたツールの 1 ターンを検証したことを示します。プロトタイプは認証情報のコピー、Pi 設定の編集、パッケージのインストール、モデル提供者への接続を行いません。終了時に一時プロファイルを削除します。固定公開プレビューには含まれず、クリーンなマシンへのインストールやリリース用インストーラーでもありません。

既存の pi-native では `git status` とリビジョンを確認してから通常の Git 手順で更新します。通常の Pi では非公開のバックアップを保持し、別のチェックアウトで設定、指示、拡張、コレクションを確認してから調整します。Setup はスクリプトのあるチェックアウトでビルドします。既存のセッションと認証は Pi のローカルストレージに残ります。[マシン固有の状態](../../docs/machine-local.md)を参照してください。

Pi ディレクトリを変更せず同じ公開プレビューを調べるには、未使用のパスを選び、以下を実行します。前提条件を確認しますが、プレビューの有効化や既存設定への統合は行いません。

```sh
preview="$HOME/pi-native-preview"
test ! -e "$preview" && git clone --no-checkout https://github.com/nurmdrafi/pi-native.git "$preview" &&
  git -C "$preview" checkout --detach d1f6af4b091b685c3ee25c1f96978d2f36c1dcdf &&
  sh "$preview/scripts/setup.sh" --check
```

変更前にプレビューの設定と拡張を自分のものと並べて確認してください。このガイドに自動移行コマンドはありません。

上記のインストールの影響を確認後、`sh "$preview/scripts/setup.sh"` を実行して別のチェックアウトをビルドします。`--install` がなくても setup はシステムのパッケージ管理を使う場合があります。依存関係とネイティブバイナリのビルド後、既存の Pi 設定やログインを使わず起動を確認します。

```sh
mkdir -p "$preview/home" "$preview/project"
cd "$preview/project" &&
  printf '%s\n' '{"type":"get_state"}' | \
    HOME="$preview/home" PI_CODING_AGENT_DIR="$preview" PI_OFFLINE=1 \
    pi --agent-dir "$preview" --offline --no-session --mode rpc --no-approve
```

成功時の応答には `"command":"get_state"` と `"success":true` が含まれます。空のホームではモデルがないという警告が出る想定です。このオフライン確認はインストール済み Pi ホスト、既存のローカル依存関係と Superbash バイナリで実行しました。4 つのネイティブバイナリもコピーした Cargo キャッシュを使い固定ソースからオフラインでビルドしました。新しくビルドした Superbash の直接呼び出しは期待するテキストと終了状態を返しました。これらは依存関係のクリーンインストールや認証済みの最初のタスクを検証していません。別のプレビューでプロバイダーを使うには、プロジェクトからプレビューのディレクトリを選択して Pi を起動します。

```sh
preview="$HOME/pi-native-preview"
pi --agent-dir "$preview"
```

そのセッションで `/login` と `/model` を使います。認証と既定のセッション保存先は既存の Pi ディレクトリから分離されています。Pi はユーザースキルや信頼済みプロジェクトのリソースを検出する場合があります。この対話経路は同じ依存関係を再利用し、モデル未設定でオフライン起動しました。プロバイダーを使った全工程の検証は未実施です。

`--check` はマシンを変更せず前提条件を報告します。`--install` は不足するシステム要件をインストールし、パッケージ管理や sudo を使う場合があります。macOS には動作する Command Line Tools、Linux には C コンパイラ、リンカー、make が必要です。Node 22.19 以上、npm、Rust 1.88 以上、Git、curl、解決可能な Pi ホストが必要です。Setup は Superbash、pidx、Docheck をビルドし、ホストの Pi パッケージをリンクします。PCRE2 対応の適切な `rg` と `fd` を使うか、チェックアウト内にコピーを用意します。プラットフォーム詳細は[セットアップと開発](../../docs/development.md#requirements)を参照。

プロバイダーには `/login`、設定済みモデルの選択には `/model` を使います。リポジトリ設定は `zai/glm-5.3` を中程度の思考で選択します。アカウントで利用可能なプロバイダーを選んでください。認証情報は Pi のローカル認証ストアに保管します。プロジェクトの信頼は既定で確認されます。信頼前に指示を確認してください。Pi は単一起動に `--approve` と `--no-approve` をサポートします。

例えば、隔離したプレビューの前提条件確認は次の出力で終了しました。

```text
== optional: Rex is unavailable on this host (needed only for subagents)
== setup prerequisites ready
```

必要なら `~/.zshenv` または `~/.bashrc` に PATH の export を保存します。正常な `pidoc` は FAIL 行を報告しません。コマンド不足の診断前に PCRE2、シェルの PATH、任意の Rex 対応の警告を確認します。

<a name="first-task"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> 最初のタスク

**ログイン前に Superbash を確認します。** ビルドした pi-native から実行します。

```sh
./bin/superbash --command 'printf "%s\n" pi-native-ready' --timeout 5
```

JSON 結果で `pi-native-ready` を探し、`"exit_code":0` を確認します。ネイティブシェルツールの実行を確認できます。プロバイダーは呼ばず、モデルが使えることも確認しません。バイナリがなければ先にビルドを完了してください。

**Pi で試します。** テストコマンドが既知の信頼できるプロジェクトで、選んだ設定の `pi` を起動し、次のプロンプトを試します。

> プロジェクトの最小の関連テストを実行し、コマンドと終了状態を報告してください。
> 失敗した場合は最初のファイルと行を報告してください。何も編集しないでください。

有用な応答はテスト名と終了状態を示します。成功時に報告すべき失敗ファイルはありません。関連テストがなければ、結果を作らずそう伝えるよう依頼します。

出力がプレビューに収まらない場合、保存済み出力の参照から不足行を取得し、テストを再実行しないでください。

含まれるチェックアウトでは、[検索復元テスト](../../benchmark/superbash-search-recovery.mjs) がモデルなしでこの経路を確認します。固定プレビューには含まれません。

```sh
node benchmark/superbash-search-recovery.mjs
```

このテストでは既知のファイルに絞ると、2 回でなく 1 回の呼び出しで同じ 1 件の一致を得ます。抜粋はプロバイダーのトークンではなく返されたバイト数です。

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

ファイルが既知なら絞った検索が有効です。全一致が必要なら保存出力をページ単位で読みます。テストは完全な復元を確認し、不完全な検索の非ゼロ終了状態を保持します。

<a name="features"></a>

## <img src="https://api.iconify.design/withicons-anime/sparkles.svg" height="18" alt="" /> 機能

ビルドやテストでは、有用な失敗情報が数行でも何ページもの出力が生じます。変更に最も近いテストを Pi に実行させ、最初の失敗を報告させてください。Superbash は一度だけ実行し、制限された結果を返し、全出力をローカルに保存できます。ログ全体を一度に会話へ送らず証拠を保持できます。セッション検索、ブラウザーツール、Rex ワーカーは必要時に読み込めます。

<a name="available-tools"></a>

### <img src="https://api.iconify.design/withicons-anime/layers.svg" height="18" alt="" /> 利用可能なツール

Superbash はモデル向けの既定ツールです。他のツールはセッション中に有効化できます。コマンドが端末で使えても、そのツールスキーマはまだモデルの文脈にない場合があります。

このチェックアウトは `settings.json` で SSE 転送を選び、自動圧縮を無効にします。プロバイダーと長いセッションに合わせ既定値を確認してください。

[シェルと権限](#shell-and-permissions) · [履歴、目標、引き継ぎ](#history-goals-and-handoff) · [ブラウザーとメディア](#browser-and-media) · [Rex ワーカー](#rex-workers) · [コマンド探索](#commands-and-session-ui) · [ペット](#desktop-pet-controls) · [ダッシュボード](#dashboard-and-private-usage)

<a name="shell-and-permissions"></a>

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> シェルと権限

Superbash は初回使用時に Rust ワーカーを起動し、生存中は再利用します。ワーカーは stdout と stderr を並行して読み取ります。大きな結果は短いプレビューとともにローカル保存できます。送信後に応答が失われたら再試行前にコマンドの影響を確認してください。タイムアウトと取消はシェルのプロセスグループを対象とします。[実行ガイド](../../docs/native/superbash.md)を参照。

`/extension on permission-gate` で[権限ゲート](../../extensions/README.md#configuring-rules)を有効にし、`/permissions` でルールを確認します。Pi のツール呼び出しを検査し、破壊的操作の前に確認を求める場合があります。OS のサンドボックスは提供しません。

<a name="history-goals-and-handoff"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> 履歴、目標、引き継ぎ

一致する履歴要求はそのターンで pidx を有効化できます。`/pidx on` で利用可能に保ち、`/pidx status` でモードを確認し、`/pidx off` で自動検索を無効にします。ローカルのセッションログを検索し、大きな抜粋は本文に埋めずファイルに保存できます。データ範囲と形式は [pidx](../../docs/native/pidx.md) を参照。

`/goal set <objective>` はセッションブランチに目標を記録します。`/goal` は対話メニューを開きます。状態には進捗、記録済み使用量、不完全な合計が表示されます。継続は追加のプロバイダー呼び出しを行う場合があります。`/goal pause` で一時停止、`/goal resume` で再開します。`/goal clear` は現在のブランチから目標を削除します。中断やプロバイダーエラーで継続が一時停止する場合があります。

対話モードでは `/handoff <goal>` が選択モデルで文脈の引き継ぎを下書きします。新しいセッションを開く前に確認、編集してください。拡張は設定ターン数の上限でセッションにつき一度引き継ぎを提案できます。下書きにはプロジェクト文脈が含まれる場合があります。[拡張の動作](../../extensions/README.md#persistent-goals)を参照。

<a name="browser-and-media"></a>

### <img src="https://api.iconify.design/withicons-anime/sparkles.svg" height="18" alt="" /> ブラウザーとメディア

Chrome では `chrome://inspect/#remote-debugging` でリモートデバッグを有効にします。通常どおり Chrome を開き、求められたら接続を承認します。次に `/browser on` と `/browser pages` を使います。タブを選んで許可を確認するか、`/browser grant <id>` で ID を指定します。選択だけではアクセスは許可されません。`/browser pause` は新規呼び出しを止め、`/browser off` はタブを開いたままブリッジを解放します。許可されたタブのログイン済み内容にアクセスできます。[ブラウザー手順](../../extensions/chrome-devtools-mcp/SETUP.md)を参照。

ループバックで稼働中のアプリには `/browser verify http://localhost:3000` が、プロジェクトにインストールされた Playwright と `routeWebSocket` 対応 Chromium（1.48+）でデスクトップとモバイル表示を確認します。`/browser evidence http://localhost:3000` はローカル成果物を保存します。

`/media on` はローカル画像ビューアーを必要時に読み込み、`/media off` はモデル向けツールを隠します。独立した[メディアプレビュー](../../docs/development.md#local-media-previews)は Pi を起動せず既存画像を結合します。

<a name="rex-workers"></a>

### <img src="https://api.iconify.design/withicons-anime/users.svg" height="18" alt="" /> Rex ワーカー

対応ホストに Rex を別途インストールし `rex new --help` を確認します。`/subagents <agent> <task>` はセッションで生成を有効化します。各ワーカーが変更できるファイルやディレクトリを指定します。重なる範囲は順番待ちとなり、独立した範囲は同時実行できます。`/workers` で結果を確認し、最後のフォローアップ後に `/subagents off` でツールを隠します。

ロール予算は経過時間、ターン数、報告コストを制限できます。付属の reviewer と多くのロールは `budget: none` を宣言します。生成前にロールを確認してください。未報告の使用量ではコスト上限を守れません。再開したワーカーは元の上限を保持しません。合計支出は親セッションの責任です。再開実行や親が終了した子には追加制限があり、[Rex ガイド](../../extensions/subagents/README.md#budgets)に記載されています。書き込み委譲前に[編成ルール](../../docs/subagent-orchestration.md)を確認してください。

<a name="commands-and-session-ui"></a>

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> コマンドとセッション UI

`/extension list` で任意の拡張を探し、`/extension on NAME` で現在のセッションに読み込みます。コマンドが利用可能でもモデル向けツールが有効とは限りません。

`/commands` はインストール済みコマンドを検索し、選択例を入力欄に下書きします。送信前に確認してください。`/context` は読み込んだ指示、`/recall` はコミット済みのプロジェクト知識、`/worktree list` はローカル Git ワークツリーを表示します。`/web` は検索を下書きします。読み取り専用レポートは矢印、Page Up と Page Down、マウススクロール、コピーの **C**、閉じる **Esc** に対応します。ブラウザーのタブ選択と取得には個別の確認があります。

<a name="desktop-pet-controls"></a>

### <img src="https://api.iconify.design/withicons-anime/sparkles.svg" height="18" alt="" /> デスクトップペットの操作

`/pets` は仲間の選択画面を開き、`/pets NAME` は直接選択します。`/pets show` でデスクトップの仲間を開きます。macOS では端末のフォーカスを奪わずドラッグできます。左クリックでなで、右クリックで餌を与えます。`/pets pet` と `/pets feed` でも同じ操作ができます。`/pets overlay` で Rex の近くに固定、`/pets detach` で解除、`/pets widget` で端末版、`/pets off` で終了します。デスクトップには Swift コマンドラインツールが必要です。[ペットガイド](../../extensions/pet/README.md)を参照。

<a name="dashboard-and-private-usage"></a>

### <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> ダッシュボードと非公開の使用量

`npm run dashboard:build` でダッシュボードを一度ビルドし、`npm run dashboard` を実行して `http://127.0.0.1:8787` を開きます。ローカルのセッションログを読み、完了済みセッションには pidx を使います。サーバーはループバックにバインドします。セッション、ライブ活動、ワーカー、ゲート情報を表示します。使用量と USD 費用はプロバイダーが記録したデータによります。

レポートにはプロジェクトパスとセッション情報が含まれます。ポート、ログディレクトリ、費用アラートの変更は[環境設定](#configuration-and-refresh)を参照。ローカル失敗台帳には `/extension on tool-errors` を実行します。`.cache/errors/` に分類と任意の終了コードを記録し、生のツールやプロバイダーデータは含めません。有効化後の失敗のみ記録します。現在までの新規セッションを集計するには次を実行します。

```sh
END="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
python3 scripts/pi-usage-audit/audit.py --end "$END" --fresh-only --summary-json
```

期間選択と非公開出力の扱いは[使用量監査ガイド](../../scripts/pi-usage-audit/README.md)を参照。生の会話記録や認証情報をレポートとともに公開しないでください。

<a name="skills--subagents"></a>

### <img src="https://api.iconify.design/withicons-anime/users.svg" height="18" alt="" /> スキルとサブエージェント

特定のタスクに `/skill:code-reviewer` や `/skill:systematic-debugging` のようなスキルを使います。[スキル索引](../../docs/skills.md) に用途があります。[Rex ロール](../../docs/features.md#agent-roles)を選び、例えば `/subagents reviewer review the staged changes` にファイル範囲を指定します。利用可能なロールは以下です。それぞれ専用のツールや認証情報が必要な場合があります。

- レビューと検証：`reviewer` は正しさ、`architect-reviewer` は構造、`security-reviewer` は信頼境界、`verifier` は受け入れ基準、`ui-verifier` は Chrome で動く UI を確認します。
- 実装：`worker` は一般変更、`frontend-engineer` はフロントエンド、`auth-worker` は認証、`map-engineer` は地図、`rust-engineer` は Rust を担当します。
- 調査：`scout` はコードを把握し、`build-diagnoser` はビルド失敗を診断、`researcher` は Web 検索、`sentry-triage` は Sentry 調査、`session-auditor` はセッション履歴分析を行います。
- 計画と保守：`product-manager` は概要を作成し、`docs-optimizer` は指示と文書をレビュー、`bench-runner` は評価を実行、`pi-mechanic` はハーネスを扱います。

`/standup`、`/optimize-docs`、`/update-changelog` などの再利用可能なプロンプトは[プロンプト索引](../../docs/features.md#prompt-templates)を参照。テンプレートはモデルのターンを開始できます。

スキルは明示的に呼び出したときにタスク固有の指示を提供するため、毎回本文を読み込む必要はありません。失敗調査には `/skill:systematic-debugging`、図には `/skill:archify`、開発文書には `/skill:documentation-writer` を試してください。追加のツールや認証情報が必要な場合があります。全一覧と前提条件は[完全なカタログ](../../docs/skills.md)を参照。

プロンプトテンプレートはモデルのターンを開始します。`/critical-thinking` は問題を診断、`/optimize-docs` は文書をレビュー、`/standup` はコミットを要約、`/ticket` は製品チケットを下書き、`/update-changelog` は変更履歴を更新します。`/issue` は issue を扱い、`/issue-orchestrator` は issue とワーカーを調整、`/harness-watch` はハーネスのフィードバックを調べます。`/commit-and-push` と `/pr-merge-assist` は Git または GitHub 操作を要求します。外部または Git 操作を承認する前にテンプレートと提案された操作を確認してください。

<a name="benchmarks"></a>

## <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> ベンチマーク

リソース図はスクリプト実行を使います。以下の対応するコーディング試験は結果、時間、推定モデル費用を測ります。

<a name="resource-use-across-13-published-harnesses"></a>

### <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> 公開された 13 のハーネスのリソース使用量

[KonghaYao のリソースベンチマーク](https://github.com/KonghaYao/harness-perf-benchmark#benchmark-results)はローカルのスクリプト化プロバイダーとプロセスツリーのサンプリングを使います。公開行には複数のバッチとホストが含まれます。以下は 2026 年 12 月 19 日取得のスナップショットで、報告されたメモリ単位を維持し、別の測定を識別しています。公開 Pi 行は標準 Pi です。これらの行は公開条件で pi-native と直接比較されていません。[ライブ図](https://konghayao.github.io/harness-perf-benchmark/)は別の生成データを使うため、この README の一覧や値と異なる場合があります。

<details>
<summary>リソース結果：版、CU、CPU、RSS（CU 昇順）</summary>

| ハーネス | 版 | CU | CPU 平均 / ピーク | RSS 平均 / ピーク (MiB) |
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
  <img src="../../docs/assets/benchmarks/resource-cohorts.svg" width="900" alt="全体スコア、CPU ピーク、RSS ピークを昇順に表示。青緑は別の pi-native ローカルリプレイ。直接比較の順位ではありません。">
</picture>

[狭い画面用の図を開く](../../docs/assets/benchmarks/resource-cohorts-mobile.svg)

元データは約 4 KB の応答で直列 100 ターンを 3 回実行したと報告しています。CPU はコア単位、RSS はプロセスツリーを含みます。CU は CPU とメモリの積分を組み合わせたベータ指標です。† は別バッチやホストを示します。ccode の CPU ピークはサンプリングの影響です。[図のソースコード](https://github.com/KonghaYao/harness-perf-benchmark/blob/main/scripts/perf/gen-chart-data.ts#L379-L381)は RSS バイトを 1,048,576 で割るため、公開表の MB を図では MiB とします。‡ 各図は昇順です。青緑は別のローカル実行で、直接比較ではありません。

別の [pi-native SDK リプレイ](../../benchmark/runs/pi-native-resource-metrics-macos-2026-12-19.md)は 3 回の 100 ターン試験でスクリプト応答 **300/300** に合格しました。中央値は実時間 **5.505 s**、サンプル CPU ピーク **169.0%**（1 コア = 100%）、ピーク RSS **224.8 MiB**、**2.032 サンプル生 CU**。ローカル生 CU はサンプルのコア秒と GiB 秒の RSS 積分を未校正で加算します。ホスト、負荷、サンプリング方法は公開試験と異なり、ローカル測定であって順位ではありません。

公開レポートは OpenCode v1、[Qwen Code](https://github.com/QwenLM/qwen-code)、[GitHub Copilot CLI](https://github.com/github/copilot-cli) を統合として挙げますが、この表にリソース結果はありません。[nwyin/pi-freehand](https://github.com/nwyin/pi-freehand) と [Pi-Bolt](https://github.com/opensec-git/Pi-Bolt) の対応結果もありません。

他のコーディングエージェントは [Aider](https://github.com/Aider-AI/aider) と [mini-swe-agent](https://github.com/SWE-agent/mini-swe-agent) を参照。リンクは pi-native との対応試験を意味しません。

<a name="matched-coding-run-pi-native-freehand-and-codex-cli"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> 対応するコーディング試験：pi-native、FreeHand、Codex CLI

12 月 18 日の対応試験は GPT-6-Luna の低 effort で各ハーネス 24 回実行しました。独立検査はすべて合格し、範囲違反は検出されませんでした。pi-native は以前の設定で、正確なコミットは未記録です。

<picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/benchmarks/harness-benchmark-mobile.svg">
  <img src="../../docs/assets/benchmarks/harness-benchmark.svg" width="768" alt="対応試験では全 3 ハーネスが 24/24 合格。pi-native は Microsoft FreeHand より未キャッシュ入力が少なく合格当たり推定費用が低い一方、総入力は多い結果です。中央値は速度優位を示しません。">
</picture>

合格数は三者同じでした。この標本では pi-native の合格当たり推定費用と観測中央値が最小でした。時間の順序だけでは再現可能な速度優位を示しません。

pi-native と Microsoft FreeHand の中央値差は 0.418 s、タスク群の区間は −1.258 から +1.629 s でした。Codex のキャッシュ書き込みは別報告されないため推定に上限を使います。価格は API 相当の推定で実請求ではありません。

**30.5%** の削減は未キャッシュ入力のみです。pi-native は Microsoft FreeHand より**総入力が 6.8% 多く**、**出力が 7.2% 多い**結果でした。

試験詳細と不確実性は[対応実行レポート](../../benchmark/runs/freehand-vs-pi-compact-2026-12-18.md)、他の実行は[ベンチマークガイド](../../docs/benchmarks.md)、古い比較は[証拠アーカイブ](../../docs/historical-evidence.md)を参照。

<a name="search-recovery-fixture"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> 検索復元のテスト

両経路は同じ一致を見つけます。対象ファイルが既知なら絞った検索で追加ページ読み取りを避けられます。図は返されたバイト数で、プロバイダートークンや RTK との比較ではありません。

<picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/benchmarks/search-recovery-mobile.svg">
  <img src="../../docs/assets/benchmarks/search-recovery.svg" width="680" alt="広域検索とページ読み取りは 2 回で 1,398 バイト。絞った検索は同じ一致を 1 回で 33 バイト返しました。">
</picture>

<a name="what-the-measurements-support"></a>

### <img src="https://api.iconify.design/withicons-anime/scale.svg" height="18" alt="" /> 測定が裏付けること

| Claim | Evidence |
| --- | --- |
| Same pass rate as Microsoft FreeHand | 24/24 in each arm of one matched run. |
| Lower estimated cost per pass and fewer uncached tokens | 12.5% and 30.5% lower, respectively; total input and output were higher. |
| Faster than Microsoft FreeHand | Not established; the timing interval includes zero. |
| Lower resource use than stock Pi or equivalence to RTK | Not established; no matched stock Pi or command-by-command RTK run is shown here. |

<a name="local-checks-and-published-resource-measurements"></a>

### <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> ローカル検査と公開リソース測定

[CLI 起動とリソース図](../../docs/benchmarks.md#offline-startup-and-scripted-tasks)

ローカルのヘルプ測定は条件ごとに 20 回で、セッションもモデルも起動しませんでした。別の読み取り、編集、テストのスクリプト試験で Pi と Claude Code はともに 27/27 合格。Pi はプロセス当たり約 439–443 ms、Claude は約 149–150 ms でした。転送とツールは異なります。Claude のプロセス中央値が低く、Pi は 3 件とも結果バイト数が少なめでした。[Oh My Pi](https://github.com/can1357/oh-my-pi) は別バッチで 15/15 合格しましたが、Pi との時間比較の勝者は示しません。以前の編集復元試験では Pi の出力が少なく、Oh My Pi は隣接アンカーなしで Pi が拒否した曖昧な編集を解決しました。版と制限は[スコアカード](../../benchmark/competitor-scorecard.md)を参照。

冷起動の `--help` のみでは Oh My Pi が 13.5 ms、Codex CLI が 16.8 ms、Pi が 146.4 ms の中央値でした。セッションや Pi 拡張は起動せず、コーディングタスクの勝者は示しません。新しいコンパイルキャッシュでの別の起動測定は Pi 内蔵ツール 195.1 ms、ネイティブラッパー 253.2 ms でした。この過去のラッパーは現行 Superbash の測定ではありません。

`python3 scripts/render-harness-comparison.py` でベンチマーク図を再生成します。`python3 scripts/theme-doc-diagrams.py` で構成図と保存済み図に同じテーマを適用します。

<a name="architecture"></a>

## <img src="https://api.iconify.design/withicons-anime/layers.svg" height="18" alt="" /> アーキテクチャ

リポジトリ設定は Pi 内蔵の読み取り、書き込み、編集、Bash ツールを除きます。[Superbash 拡張](../../extensions/superbash/index.ts)が Pi のツールインターフェースを扱い、実行を [Rust ワーカー](../../rust-tools/superbash/)に委譲します。任意のツールは Chrome や Rex など別プロセスに接続できます。統合は[拡張一覧](../../extensions/README.md)、コンポーネントの網羅範囲は[テスト索引](../../tests/README.md)を参照。

<picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/architecture/pi-native-mobile.svg">
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/assets/architecture/pi-native-dark.svg">
  <img src="../../docs/assets/architecture/pi-native-light.svg" width="700" alt="Pi は Superbash 拡張と Rust ワーカーを通じローカルシェルを呼びます。結果はプレビューと状態を返し、保存時には復元ファイルを提供します。ブラウザー、pidx、Rex は必要時に読み込みます。">
</picture>

- **Pi に残る役割。** Pi はプロバイダー選択、セッション、プロジェクト文脈を引き続き管理します。Superbash はローカルコマンドの実行方法とモデルに届く出力量を変えます。Pi のモデルループは置き換えません。
- **出力が切れた場合。** Superbash は終了状態をプレビューと分けます。長いビルドで失敗行が隠れ、復元パスがあれば、再実行せず保存ログを検索またはページ単位で読みます。プレビューは完全なログではありません。
- **必要時の読み込み。** 拡張のインストールやスラッシュコマンドの表示は、ツールスキーマがモデル文脈にあることを意味しません。`/extension list` で確認し、タスク用の拡張を読み込みます。任意ツールはローカルシェルをサンドボックスにはしません。

<a name="reference"></a>

## <img src="https://api.iconify.design/withicons-anime/book-open.svg" height="18" alt="" /> リファレンス

<a name="reusable-scripts"></a>

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> 再利用可能なスクリプト

チェックアウトでは `npm run workflow -- help`、別リポジトリからは `node "$HOME/.pi/agent/scripts/workflow.mjs" help` を使います。対話式 `/workflow` はローカルショートカットを提供します。例えば `/workflow review summary` は作業ツリーの件数、`/workflow check whitespace` は追跡済み変更を確認します。パッチプレビューは行を省く場合があるため、必要なら対象範囲の Git diff 全体を確認します。

```sh
node scripts/workflow.mjs catalog
npm run release:prep -- summary v1.83.0 HEAD
node scripts/session-cost.mjs --help
```

実際のリリース基点を選んでください。リリース準備は履歴をローカルで要約します。引数、出力制限、検証は[再利用スクリプト](../../docs/workflows.md)を参照。

<a name="configuration-and-refresh"></a>

### <img src="https://api.iconify.design/withicons-anime/key.svg" height="18" alt="" /> 設定と更新

Husky の merge と rewrite フックは必要時に `scripts/after-pull.sh` で依存関係とネイティブビルドを更新します。最新の pull 後でも設定の修復には `sh scripts/after-pull.sh` を直接実行します。Self-heal は任意です。`/extension on self-heal` で読み込み、シェル設定とネイティブリンクの同期前に確認します。

| 設定 | 効果 |
| --- | --- |
| `PI_CODING_AGENT_DIR` | Pi エージェント設定ディレクトリ |
| `SUPERBASH_BIN` | 分離実行用にシェルバイナリを上書き |
| `PI_PIDX_BIN`, `PI_PIDX_MAX_INLINE` | 索引バイナリを選択またはインライン出力を制限 |
| `PI_SUBAGENT_MAX_CONCURRENT` | ワーカー同時実行数の上限 |
| `PI_SUBAGENT_MAX_AUTO_RESUMES` | 一時的なワーカー再開を制限 |
| `HANDOFF_TURN_LIMIT` | 引き継ぎ提案のターン間隔 |
| `PI_MANAGED_INSTALL_ROOT` | ホストパッケージのリンク時に管理対象 Pi リリースを特定 |
| `PI_DASH_PORT` | ダッシュボードのループバックポート |
| `PI_DASH_SESSIONS_DIR` | ダッシュボードが索引化するセッションディレクトリ |
| `PI_DASH_SESSION_BUDGET` | セッションごとの USD 警告閾値、ゼロで無効 |

Pi は `PI_SESSION_ID`、`PI_SESSION_FILE`、`PI_PROVIDER`、`PI_MODEL`、`PI_REASONING_LEVEL` を通じてセッション識別とモデル情報をシェルに渡します。[拡張ガイド](../../extensions/README.md)に追加設定とルール既定値があります。

<a name="how-you-can-help"></a>

### <img src="https://api.iconify.design/withicons-anime/handshake.svg" height="18" alt="" /> 貢献するには

プラットフォームでオフライン検査を実行し、`pidoc` の出力で設定失敗を報告するか、独立した正しさの確認を伴う対応試験を提案してください。文書やスキルの修正も歓迎します。[貢献](../../CONTRIBUTING.md)、[行動規範](../../CODE_OF_CONDUCT.md)、[セキュリティ報告](../../SECURITY.md)を参照。

<a name="docs"></a>

### <img src="https://api.iconify.design/withicons-anime/book-open.svg" height="18" alt="" /> ドキュメント

- [ネイティブツール](../../docs/native-tools.md)と [Superbash 実行](../../docs/native/superbash.md)
- [スキル](../../docs/skills.md)、[ロールとプロンプト](../../docs/features.md)
- [サブエージェント編成](../../docs/subagent-orchestration.md)
- [設計ルール](../../rules/design-rules.md)と[ハーネス工学スキル](../../skills/harness-engineer/SKILL.md)
- [開発](../../docs/development.md)、[拡張一覧](../../extensions/README.md)、[変更履歴](../../CHANGELOG.md)
- [測定方法と結果](../../docs/benchmarks.md)

<a name="verification"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> 検証

インストール確認は[クイックスタート](#quick-start)、推論なしのシェル出力確認は[最初のタスク](#first-task)を参照。[オフライン検証](../../benchmark/README.md)に残りのテストがあります。

<a name="development"></a>

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> 開発

```sh
npm run typecheck
npm run lint:agents
npm run doc:check
npm test
npm run dashboard:build
```

`npm run check` はこれらをまとめて実行します。`npm run doc:check` は Docheck、文脈予算検査、プロンプト監査を実行します。Rust の変更には `cargo test --manifest-path rust-tools/Cargo.toml --locked` を使います。[開発ガイド](../../docs/development.md)はワークスペース、Pi 更新事前確認、プラットフォーム要件を扱います。[貢献](../../CONTRIBUTING.md)と [MIT ライセンス](../../LICENSE)を参照。

<a name="license"></a>

### <img src="https://api.iconify.design/withicons-anime/scale.svg" height="18" alt="" /> ライセンス

[MIT](../../LICENSE) © nurmdrafi

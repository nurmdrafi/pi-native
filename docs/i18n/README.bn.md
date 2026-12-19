# pi-native

<img src="../../docs/assets/pi-native-mark.svg" alt="pi-native-এর গিয়ার ও পাই লোগো" width="96">

[![stars](https://img.shields.io/github/stars/nurmdrafi/pi-native?label=stars&logo=github&logoColor=white&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/stargazers)
[![CI](https://img.shields.io/github/actions/workflow/status/nurmdrafi/pi-native/ci.yml?label=CI&logo=githubactions&logoColor=2088FF&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/actions/workflows/ci.yml)
[![release](https://img.shields.io/github/v/release/nurmdrafi/pi-native?logo=github&logoColor=white&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/releases)
[![tests](https://img.shields.io/badge/tests-suite-555?labelColor=24292f&style=flat-square)](../../tests/)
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

[English](../../README.md#pi-native) · **বাংলা** · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Français](README.fr.md) · [Español](README.es.md)

CI ও রিলিজ ব্যাজ যথাক্রমে রিপোজিটরির ডিফল্ট ব্রাঞ্চ ও সর্বশেষ প্রকাশিত রিলিজের তথ্য দেখায়।

**Pi রাখুন। মডেলে বিল্ড ও টেস্টের কম আউটপুট পাঠান।** pi-native অফিসিয়াল [Pi coding agent](https://github.com/earendil-works/pi)-এর ওপর চলে এবং Pi-এর সেশন, প্রোভাইডার ও স্কিল অক্ষুণ্ন রাখে। Superbash সংক্ষিপ্ত প্রিভিউ ও এক্সিট স্ট্যাটাস দেয়। সম্পূর্ণ আউটপুট সংরক্ষিত হলে, কমান্ড আবার না চালিয়েই রেফারেন্স দিয়ে বাকি লাইন উদ্ধার করা যায়।

একটি [অফলাইন সার্চ ফিক্সচারে](#first-task) Superbash 3,148 বাইটের ফলাফল থেকে প্রায় 800 বাইট ফেরত দিয়েছে, আর পরে উদ্ধারের জন্য সম্পূর্ণ আউটপুট রেখেছে।

<a href="#quick-start"><picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/benchmarks/benchmark-intro-mobile.svg">
  <img src="../../docs/assets/benchmarks/benchmark-intro.svg" width="680" alt="নতুন বা বিদ্যমান Pi ইনস্টলেশনে pi-native ব্যবহার করে দেখুন। একই শর্তের একটি পরীক্ষায়: 30.5% কম আনক্যাশড ইনপুট টোকেন, প্রতি পাসে 12.5% কম আনুমানিক খরচ, এবং মধ্যক সময় 12.72 s বনাম 13.14 s।">
</picture></a>

একই শর্তে GPT-6-Luna Low দিয়ে চালানো পরীক্ষায় pi-native ও [Microsoft FreeHand](https://github.com/microsoft/FreeHand) উভয়েই 24/24 পাস করেছে। pi-native-এর মোট ইনপুট ও আউটপুট টোকেন বেশি ছিল; গতিতে এগিয়ে থাকার প্রমাণ পাওয়া যায়নি। [চার্ট ও পরীক্ষার শর্ত দেখুন](#benchmarks)।

[দ্রুত শুরু](#quick-start) · [ফিচার](#features) · [বেঞ্চমার্ক](#benchmarks) · [আর্কিটেকচার](#architecture) · [রেফারেন্স](#reference)

<a name="quick-start"></a>

## <img src="https://api.iconify.design/withicons-anime/rocket.svg" height="18" alt="" /> দ্রুত শুরু

<a name="fresh-checkout"></a>

### <img src="https://api.iconify.design/withicons-anime/rocket.svg" height="18" alt="" /> নতুন চেকআউট

**`~/.pi/agent` না থাকলে এখান থেকে শুরু করুন।** macOS বা Linux-এ নিচের ব্লকটি কপি করে একটি নির্দিষ্ট সংস্করণের [পাবলিক Superbash প্রিভিউ](https://github.com/nurmdrafi/pi-native/commit/d1f6af4b091b685c3ee25c1f96978d2f36c1dcdf) নামান এবং পূর্বশর্ত যাচাই করুন। ওই ডিরেক্টরি আগে থেকে থাকলে কমান্ডটি থেমে যাবে। এই প্রিভিউটি স্থায়ী Goal চালুর আগের; ট্যাগ করা রিলিজের জন্য [সেই রিলিজের README](https://github.com/nurmdrafi/pi-native/releases/latest) দেখুন।

প্রিভিউ নামাতে Git ও একটি macOS বা Linux হোস্ট লাগবে। বিল্ডের জন্য Node, Rust, C বিল্ড টুল ও Pi প্রয়োজন। নিচে পূর্বশর্তের বিস্তারিত আছে। এই README বর্তমান চেকআউটের ফিচার বর্ণনা করে। পিন করা প্রিভিউতে পরের ফিচার ও ফিক্সচার, যেমন স্থায়ী Goal বা সার্চ রিকভারি ফিক্সচার, না-ও থাকতে পারে। পিন করা কমিটটি Git দিয়ে নামানো না গেলে, অন্য রিভিশন বেছে নেওয়ার আগে থেমে সেটির প্রাপ্যতা যাচাই করুন। অন্য রিভিশনে ফিচার ভিন্ন হতে পারে।

```sh
destination="$HOME/.pi/agent"
test ! -e "$destination" && git clone --no-checkout https://github.com/nurmdrafi/pi-native.git "$destination" &&
  git -C "$destination" checkout --detach d1f6af4b091b685c3ee25c1f96978d2f36c1dcdf &&
  sh "$destination/scripts/setup.sh" --check
```

পূর্বশর্ত যাচাইয়ের পর প্রিভিউটি বিল্ড করুন। অনুপস্থিত পূর্বশর্ত সেটআপ দিয়ে ইনস্টল করাতে চাইলে তবেই `--install` ব্যবহার করুন; এতে `sudo` চাইতে পারে। উভয় পদ্ধতিই npm ডিপেন্ডেন্সি নামায় এবং প্রয়োজনে এই চেকআউটের জন্য `rg` ও `fd` বিল্ড করতে পারে। সাধারণ সেটআপও `gh` বা `jq` অনুপস্থিত থাকলে প্যাকেজ ম্যানেজার ব্যবহার করতে পারে।

```sh
cd "$HOME/.pi/agent"
sh scripts/setup.sh
# To provision missing prerequisites instead: sh scripts/setup.sh --install
```

সেটআপ সফল হলে ইনস্টলেশন যাচাই করুন:

```sh
export PATH="$HOME/.pi/agent/bin:$PATH"
pidoc
```

`pidoc`-এ কোনো **FAIL** থাকা উচিত নয়। তারপর প্রজেক্ট ডিরেক্টরি থেকে `pi` চালান। সাইন ইন করতে `/login` এবং মডেল বেছে নিতে `/model` ব্যবহার করুন। নতুন শেলেও `pidoc` পেতে PATH সেটিংটি শেলের স্টার্টআপ ফাইলে যোগ করুন। সেটআপ বা `pidoc` ব্যর্থ হলে সংশ্লিষ্ট লাইন পড়ুন এবং এগোনোর আগে [সেটআপ ও ডেভেলপমেন্ট গাইড](../../docs/development.md#requirements) দেখুন।

<a name="existing-pi-installation"></a>

### <img src="https://api.iconify.design/withicons-anime/key.svg" height="18" alt="" /> বিদ্যমান Pi ইনস্টলেশন

**বর্তমান প্রোফাইল না বদলেই পরীক্ষা করুন (macOS-এর লোকাল প্রোটোটাইপ)।** বিল্ড করা এমন একটি pi-native চেকআউটে নিচের কমান্ড চালান যেখানে প্রোটোটাইপটি আছে এবং Node ও Pi SDK ডিপেন্ডেন্সি আগে থেকে প্রস্তুত:

```sh
sh scripts/try-pi-native.sh
```

পরীক্ষা পাস করার অর্থ অস্থায়ী প্রোফাইলটি Superbash লোড করেছে এবং নেটওয়ার্ক বন্ধ রেখে স্ক্রিপ্টেড একটি টুল টার্ন যাচাই করেছে। প্রোটোটাইপটি শংসাপত্র কপি করে না, Pi-এর কনফিগারেশন বদলায় না, প্যাকেজ ইনস্টল করে না এবং কোনো মডেল প্রোভাইডারের সঙ্গে যোগাযোগ করে না। বেরিয়ে যাওয়ার সময় অস্থায়ী প্রোফাইলটি মুছে ফেলে। এটি পিন করা পাবলিক প্রিভিউতে নেই এবং নতুন মেশিনের ইনস্টলেশন পরীক্ষা বা রিলিজ ইনস্টলার নয়।

pi-native আগে থেকেই চেকআউট করা থাকলে আপনার নিয়মিত Git পদ্ধতিতে আপডেট করার আগে `git status` ও বর্তমান রিভিশন দেখুন। সাধারণ Pi ইনস্টলেশনের ক্ষেত্রে ব্যক্তিগত ব্যাকআপ রাখুন এবং একত্র করার আগে সেটিংস, নির্দেশনা, এক্সটেনশন ও কালেকশন আলাদা চেকআউটে পর্যালোচনা করুন। সেটআপ স্ক্রিপ্ট যে চেকআউটে থাকে, সেখানেই বিল্ড করে। বর্তমান সেশন ও প্রমাণীকরণ Pi-এর লোকাল স্টোরেজেই থাকে। [মেশিনে সংরক্ষিত ডেটা](../../docs/machine-local.md) দেখুন।

Pi ডিরেক্টরি না বদলে একই পাবলিক প্রিভিউ দেখতে একটি অব্যবহৃত পাথ বেছে নিয়ে নিচের কমান্ড চালান। এটি পূর্বশর্ত যাচাই করে, প্রিভিউ চালু করে না বা বর্তমান কনফিগারেশনের সঙ্গে মেশায় না।

```sh
preview="$HOME/pi-native-preview"
test ! -e "$preview" && git clone --no-checkout https://github.com/nurmdrafi/pi-native.git "$preview" &&
  git -C "$preview" checkout --detach d1f6af4b091b685c3ee25c1f96978d2f36c1dcdf &&
  sh "$preview/scripts/setup.sh" --check
```

পরিবর্তন করার আগে নিজের সেটিংস ও এক্সটেনশনের সঙ্গে প্রিভিউয়েরগুলো মিলিয়ে দেখুন। এই গাইডে স্বয়ংক্রিয় মাইগ্রেশন কমান্ড নেই।

উপরের ইনস্টলেশন-সংক্রান্ত প্রভাবগুলো বুঝে আলাদা চেকআউটটি বিল্ড করতে `sh "$preview/scripts/setup.sh"` চালান। `--install` ছাড়াও সেটআপ সিস্টেম প্যাকেজ ম্যানেজার ব্যবহার করতে পারে। ডিপেন্ডেন্সি ও নেটিভ বাইনারি বিল্ড হলে বর্তমান Pi কনফিগারেশন বা সাইন-ইন ছাড়াই স্টার্টআপ যাচাই করুন:

```sh
mkdir -p "$preview/home" "$preview/project"
cd "$preview/project" &&
  printf '%s\n' '{"type":"get_state"}' | \
    HOME="$preview/home" PI_CODING_AGENT_DIR="$preview" PI_OFFLINE=1 \
    pi --agent-dir "$preview" --offline --no-session --mode rpc --no-approve
```

সফল উত্তরে `"command":"get_state"` ও `"success":true` থাকে। ফাঁকা হোম ডিরেক্টরির জন্য কোনো মডেল নেই বলে সতর্কতা আসা স্বাভাবিক। অফলাইন যাচাইটি ইনস্টল করা Pi হোস্ট, বিদ্যমান লোকাল ডিপেন্ডেন্সি ও Superbash বাইনারি ব্যবহার করে করা হয়েছিল। কপি করা Cargo ক্যাশ দিয়ে পিন করা সোর্স থেকে চারটি নেটিভ বাইনারিও অফলাইনে বিল্ড হয়েছিল। সদ্য বিল্ড করা Superbash সরাসরি চালিয়ে প্রত্যাশিত টেক্সট ও এক্সিট স্ট্যাটাস পাওয়া গেছে। এগুলো নতুন করে ডিপেন্ডেন্সি ইনস্টল বা লগইন করে প্রথম কাজ চালানো যাচাই করে না। আলাদা প্রিভিউতে প্রোভাইডার ব্যবহার করতে প্রজেক্ট থেকে প্রিভিউ ডিরেক্টরি নির্বাচন করে Pi চালান:

```sh
preview="$HOME/pi-native-preview"
pi --agent-dir "$preview"
```

ওই সেশনে `/login` ও `/model` ব্যবহার করুন। এর প্রমাণীকরণ ও ডিফল্ট সেশন স্টোরেজ বর্তমান Pi ডিরেক্টরি থেকে আলাদা। তবু Pi ব্যবহারকারীর নিজস্ব স্কিল ও বিশ্বস্ত প্রজেক্ট রিসোর্স খুঁজে পেতে পারে। একই বিদ্যমান ডিপেন্ডেন্সি দিয়ে এবং কোনো মডেল কনফিগার না করেই অফলাইনে ইন্টার‌্যাক্টিভ মোড খোলা গেছে। কোনো প্রোভাইডার দিয়ে শুরু থেকে শেষ পর্যন্ত যাচাই হয়নি।

`--check` মেশিন না বদলিয়ে পূর্বশর্ত দেখায়। `--install` অনুপস্থিত সিস্টেম ডিপেন্ডেন্সি ইনস্টল, প্যাকেজ ম্যানেজার ব্যবহার এবং `sudo` অনুরোধ করতে পারে। macOS-এ কার্যকর Command Line Tools আর Linux-এ C কম্পাইলার, লিংকার ও `make` দরকার। Node 22.19 বা নতুন, npm, Rust 1.88 বা নতুন, Git, curl এবং শনাক্ত করা যায় এমন Pi হোস্ট প্রয়োজন। সেটআপ Superbash, pidx ও Docheck বিল্ড করে এবং হোস্টের Pi প্যাকেজ লিংক করে। PCRE2-সহ উপযুক্ত `rg` ও `fd` ব্যবহার করে, না থাকলে চেকআউটের ভেতরেই কপি তৈরি করে। প্ল্যাটফর্মভেদে বিস্তারিত জানতে [সেটআপ ও ডেভেলপমেন্ট](../../docs/development.md#requirements) দেখুন।

প্রোভাইডারের জন্য `/login` এবং কনফিগার করা মডেল বেছে নিতে `/model` ব্যবহার করুন। রিপোজিটরির সেটিংসে `zai/glm-5.3` এবং medium thinking নির্বাচন করা আছে। আপনার অ্যাকাউন্টে যে প্রোভাইডার আছে সেটি বেছে নিন। শংসাপত্র Pi-এর লোকাল প্রমাণীকরণ স্টোরে রাখুন। ডিফল্টভাবে Pi প্রজেক্টকে বিশ্বাস করার আগে জানতে চায়; অনুমোদনের আগে প্রজেক্টের নির্দেশনা পড়ুন। নির্দিষ্ট একবার চালানোর জন্য Pi `--approve` ও `--no-approve` সমর্থন করে।

উদাহরণ হিসেবে, আলাদা প্রিভিউয়ের পূর্বশর্ত পরীক্ষার শেষ আউটপুট ছিল:

```text
== optional: Rex is unavailable on this host (needed only for subagents)
== setup prerequisites ready
```

প্রয়োজনে PATH সেটিংটি `~/.zshenv` বা `~/.bashrc`-এ রাখুন। সুস্থ সেটআপে `pidoc` কোনো FAIL দেখায় না। কমান্ড না পাওয়ার সমস্যা খোঁজার আগে PCRE2, শেলের PATH এবং ঐচ্ছিক Rex সমর্থন নিয়ে সতর্কবার্তা দেখুন।

<a name="first-task"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> প্রথম কাজ

**সাইন ইন করার আগে Superbash যাচাই করুন।** বিল্ড করা pi-native চেকআউটের যে কোনোটি থেকে চালান:

```sh
./bin/superbash --command 'printf "%s\n" pi-native-ready' --timeout 5
```

JSON ফলে `pi-native-ready` এবং `"exit_code":0` আছে কি না দেখুন। এতে নেটিভ শেল টুলটি চলেছে নিশ্চিত হয়। কোনো প্রোভাইডার কল হয় না এবং মডেল টুলটি ব্যবহার করতে পারে কি না, তা প্রমাণ হয় না। বাইনারি না থাকলে এগোনোর আগে চেকআউটটির বিল্ড শেষ করুন।

**Pi দিয়ে পরীক্ষা করুন।** পরিচিত টেস্ট কমান্ডসহ একটি বিশ্বস্ত প্রজেক্টে বেছে নেওয়া কনফিগারেশন দিয়ে `pi` চালু করুন। তারপর এই প্রম্পটটি দিন:

> প্রজেক্টের প্রাসঙ্গিক সবচেয়ে ছোট টেস্টটি চালাও। কমান্ড ও এক্সিট স্ট্যাটাস জানাও। ব্যর্থ হলে প্রথম ব্যর্থ ফাইল ও লাইনটিও জানাও। কোনো ফাইল বদলাবে না।

ভালো উত্তরে টেস্টের নাম ও এক্সিট স্ট্যাটাস থাকে। টেস্ট পাস করলে কোনো ব্যর্থ ফাইল দেখানোর দরকার নেই। প্রাসঙ্গিক টেস্ট না থাকলে ফল বানানোর বদলে সেটি স্পষ্ট বলতে বলুন।

আউটপুট প্রিভিউতে না ধরলে টেস্ট আবার না চালিয়ে সংরক্ষিত আউটপুটের রেফারেন্স দিয়ে বাকি লাইন পড়ুন।

যে চেকআউটে এটি আছে, সেখানে [সার্চ রিকভারি ফিক্সচার](../../benchmark/superbash-search-recovery.mjs) মডেল ছাড়াই এই পদ্ধতি যাচাই করে। পিন করা প্রিভিউতে এটি নেই।

```sh
node benchmark/superbash-search-recovery.mjs
```

এই ফিক্সচারে পরিচিত ফাইলের মধ্যে খুঁজলে একই একটিমাত্র ম্যাচ দুই কলের বদলে এক কলে পাওয়া যায়। নিচের সংখ্যাগুলো ফেরত দেওয়া বাইট, প্রোভাইডারের টোকেন নয়:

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

ফাইলটি জানা থাকলে সীমিত সার্চ কাজে দেয়। সব ম্যাচ দরকার হলে সংরক্ষিত আউটপুট পৃষ্ঠা ধরে পড়ুন। ফিক্সচারটি সম্পূর্ণ ফল পুনরুদ্ধার পরীক্ষা করে এবং অসম্পূর্ণ সার্চের শূন্য নয় এমন এক্সিট স্ট্যাটাস অক্ষুণ্ন রাখে।

<a name="features"></a>

## <img src="https://api.iconify.design/withicons-anime/sparkles.svg" height="18" alt="" /> ফিচার

বিল্ড ও টেস্টের আউটপুট অনেক বড় হতে পারে, যদিও ব্যর্থতার মূল তথ্য মাত্র কয়েকটি লাইনে থাকে। যেমন, আপনার পরিবর্তনের সবচেয়ে কাছের টেস্টটি চালিয়ে প্রথম ব্যর্থতা জানাতে Pi-কে বলুন। Superbash কমান্ড একবার চালায়, সীমিত আকারের ফল ফেরত দেয় এবং পরে ব্যবহারের জন্য পূর্ণ আউটপুট লোকালি সংরক্ষণ করতে পারে। ফলে পুরো লগ একসঙ্গে কথোপকথনে না পাঠিয়েও প্রমাণ হাতে থাকে। প্রয়োজন অনুযায়ী সেশন সার্চ, ব্রাউজার টুল ও Rex ওয়ার্কার লোড করা যায়।

<a name="available-tools"></a>

### <img src="https://api.iconify.design/withicons-anime/layers.svg" height="18" alt="" /> উপলভ্য টুল

মডেলের জন্য Superbash ডিফল্ট টুল। সেশন চলাকালীন অন্য টুল চালু করা যায়। কোনো কমান্ড টার্মিনালে উপলভ্য থাকলেও তার টুল স্কিমা মডেলের কনটেক্সটে তখনও না-ও থাকতে পারে।

এই চেকআউট `settings.json`-এ SSE ট্রান্সপোর্ট বেছে নেয় এবং স্বয়ংক্রিয় কমপ্যাকশন বন্ধ রাখে। আপনার প্রোভাইডার ও দীর্ঘ সেশনের জন্য এই ডিফল্টগুলো যাচাই করুন।

[শেল ও অনুমতি](#shell-and-permissions) · [ইতিহাস, Goal ও হ্যান্ডঅফ](#history-goals-and-handoff) · [ব্রাউজার ও মিডিয়া](#browser-and-media) · [Rex ওয়ার্কার](#rex-workers) · [কমান্ড খোঁজা](#commands-and-session-ui) · [পোষা সঙ্গী](#desktop-pet-controls) · [ড্যাশবোর্ড](#dashboard-and-private-usage)

<a name="shell-and-permissions"></a>

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> শেল ও অনুমতি

প্রথমবার ব্যবহার করলে Superbash একটি Rust ওয়ার্কার চালু করে, এবং সেটি চলা পর্যন্ত পুনর্ব্যবহার করে। ওয়ার্কার একই সময়ে `stdout` ও `stderr` পড়ে নেয়। বড় ফলাফলের সংক্ষিপ্ত প্রিভিউ ফেরত দিয়ে পূর্ণ আউটপুট লোকালি সংরক্ষণ করা যায়। কমান্ড জমা দেওয়ার পর উত্তর হারালে, পুনরায় চালানোর আগে কমান্ডের প্রভাব যাচাই করুন। সময়সীমা ও বাতিলের নির্দেশ শেলের পুরো প্রসেস গ্রুপে প্রযোজ্য। [এক্সিকিউশন গাইড](../../docs/native/superbash.md) দেখুন।

[Permission gate](../../extensions/README.md#configuring-rules) চালু করতে `/extension on permission-gate` দিন, তারপর `/permissions` দিয়ে নিয়ম দেখুন। এটি Pi-এর টুল কল পরীক্ষা করে এবং ক্ষতিকর পরিবর্তনের আগে সম্মতি চাইতে পারে। এটি অপারেটিং সিস্টেমের স্যান্ডবক্স নয়।

<a name="history-goals-and-handoff"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> ইতিহাস, Goal ও হ্যান্ডঅফ

ইতিহাসে খোঁজার উপযুক্ত অনুরোধ এলে ওই টার্নের জন্য pidx সক্রিয় হতে পারে। সচল রাখতে `/pidx on`, মোড দেখতে `/pidx status`, এবং স্বয়ংক্রিয় খোঁজ বন্ধ করতে `/pidx off` ব্যবহার করুন। এটি লোকাল সেশন লগে খোঁজে এবং বড় অংশ কথোপকথনে সরাসরি না বসিয়ে ফাইলে রাখতে পারে। কোন ডেটায় খোঁজে ও কী ফরম্যাটে ফেরত দেয়, তা জানতে [pidx](../../docs/native/pidx.md) দেখুন।

`/goal set <objective>` সেশনের ব্রাঞ্চে একটি লক্ষ্য রেকর্ড করে। `/goal` ইন্টার‌্যাক্টিভ মেনু খোলে। স্ট্যাটাসে অগ্রগতি, রেকর্ড করা ব্যবহার এবং অসম্পূর্ণ মোট হিসাব দেখা যায়। কাজ চালিয়ে গেলে প্রোভাইডারে আরও কল হতে পারে। `/goal pause` দিয়ে বিরতি দিন, `/goal resume` দিয়ে আবার শুরু করুন। `/goal clear` বর্তমান ব্রাঞ্চ থেকে লক্ষ্য সরায়। বাতিল বা প্রোভাইডারের ত্রুটির পর পর্যালোচনার জন্য কাজ থেমে যেতে পারে।

ইন্টার‌্যাক্টিভ মোডে `/handoff <goal>` নির্বাচিত মডেল দিয়ে অন্য সেশনে কনটেক্সট নেওয়ার খসড়া তৈরি করে। নতুন সেশন খোলার আগে খসড়াটি পর্যালোচনা ও সম্পাদনা করুন। নির্ধারিত টার্নের সীমায় এক্সটেনশন সেশনপ্রতি একবার হ্যান্ডঅফের প্রস্তাব দিতে পারে। খসড়ায় প্রজেক্টের কনটেক্সট থাকতে পারে। [এক্সটেনশনের আচরণ](../../extensions/README.md#persistent-goals) দেখুন।

<a name="browser-and-media"></a>

### <img src="https://api.iconify.design/withicons-anime/sparkles.svg" height="18" alt="" /> ব্রাউজার ও মিডিয়া

Chrome-এ `chrome://inspect/#remote-debugging` থেকে রিমোট ডিবাগিং চালু করুন। স্বাভাবিকভাবে Chrome খুলে অনুরোধ এলে সংযোগের অনুমতি দিন। তারপর `/browser on` ও `/browser pages` ব্যবহার করুন। ট্যাব নির্বাচন করে অনুমতি নিশ্চিত করুন, অথবা ID দিয়ে `/browser grant <id>` ব্যবহার করুন। শুধু ট্যাব নির্বাচন করলে প্রবেশাধিকার পাওয়া যায় না। `/browser pause` নতুন কল থামায়, আর `/browser off` ট্যাব খোলা রেখেই ব্রিজ বিচ্ছিন্ন করে। ব্রিজ অনুমতি পাওয়া ট্যাবের সাইন-ইন করা কনটেন্ট দেখতে পারে। [ব্রাউজার গাইড](../../extensions/chrome-devtools-mcp/SETUP.md) দেখুন।

লোকাল লুপব্যাকে অ্যাপ আগে থেকে চললে `/browser verify http://localhost:3000` দিয়ে ডেস্কটপ ও মোবাইল ভিউ যাচাই করা যায়। এর জন্য প্রজেক্টে Playwright এবং `routeWebSocket` সমর্থনসহ Chromium (1.48+) দরকার। `/browser evidence http://localhost:3000` লোকাল প্রমাণ সংরক্ষণ করে।

`/media on` প্রয়োজনে লোকাল ছবি দেখার টুল লোড করে; `/media off` মডেলের কাছ থেকে টুলটি আড়াল করে। স্বতন্ত্র [মিডিয়া প্রিভিউ](../../docs/development.md#local-media-previews) Pi চালু না করেই বিদ্যমান ছবি একত্র করে।

<a name="rex-workers"></a>

### <img src="https://api.iconify.design/withicons-anime/users.svg" height="18" alt="" /> Rex ওয়ার্কার

সমর্থিত হোস্টে Rex আলাদাভাবে ইনস্টল করে `rex new --help` যাচাই করুন। `/subagents <agent> <task>` সেশনে ওয়ার্কার চালু করার সুবিধা সক্রিয় করে। প্রতিটি ওয়ার্কার কোন ফাইল বা ডিরেক্টরি বদলাতে পারবে তা নির্ধারণ করুন। একই পাথে কাজগুলো সারিতে থাকে; আলাদা পাথের কাজ একসঙ্গে চলতে পারে। `/workers` দিয়ে ফলাফল দেখুন। শেষ ফলো-আপের পর `/subagents off` দিয়ে টুলগুলো আড়াল করুন।

রোলের বাজেট সময়, টার্ন ও রিপোর্ট করা খরচ সীমিত করতে পারে। সঙ্গে দেওয়া `reviewer` ও আরও অনেক রোলে `budget: none` আছে; ওয়ার্কার চালুর আগে রোলটি দেখুন। ব্যবহারের তথ্য রিপোর্ট না হলে খরচের সীমা কার্যকর করা যায় না। আবার চালু করা ওয়ার্কার পুরোনো সীমা ধরে রাখে না। সব ওয়ার্কারের মোট খরচের দায় মূল সেশনের। পুনরায় চালু করা রান ও যেসব চাইল্ডের প্যারেন্ট সেশন শেষ হয়েছে, তাদের জন্য [Rex গাইডে](../../extensions/subagents/README.md#budgets) অতিরিক্ত সীমা আছে। লেখার কাজ দেওয়ার আগে [ওয়ার্কার পরিচালনার নিয়ম](../../docs/subagent-orchestration.md) পড়ুন।

<a name="commands-and-session-ui"></a>

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> কমান্ড ও সেশন ইন্টারফেস

ঐচ্ছিক এক্সটেনশন খুঁজতে `/extension list` এবং বর্তমান সেশনে একটি লোড করতে `/extension on NAME` ব্যবহার করুন। কমান্ড পাওয়া যাচ্ছে মানেই মডেলের জন্য তার টুল সক্রিয়, এমন নয়।

`/commands` ইনস্টল করা কমান্ডে খোঁজ করে এবং নির্বাচিত উদাহরণ ইনপুট ঘরে খসড়া হিসেবে বসায়। জমা দেওয়ার আগে খসড়া দেখুন। `/context` লোড হওয়া নির্দেশনা দেখায়, `/recall` কমিট করা প্রজেক্টের কোনো শিক্ষা বেছে নেয়, `/worktree list` লোকাল Git worktree দেখায়, আর `/web` সার্চের খসড়া বানায়। শুধু-পাঠযোগ্য রিপোর্টে তীরচিহ্ন, Page Up ও Page Down, মাউস স্ক্রল, কপি করতে **C** এবং বন্ধ করতে **Esc** ব্যবহার করুন। ব্রাউজার ট্যাব নির্বাচন ও ক্যাপচারের নিজস্ব সম্মতি ধাপ আছে।

<a name="desktop-pet-controls"></a>

### <img src="https://api.iconify.design/withicons-anime/sparkles.svg" height="18" alt="" /> ডেস্কটপে পোষা সঙ্গীর নিয়ন্ত্রণ

`/pets` সঙ্গী বেছে নেওয়ার মেনু খোলে। `/pets NAME` সরাসরি একটি বেছে নেয়। ডেস্কটপে দেখাতে `/pets show` ব্যবহার করুন। macOS-এ টার্মিনালের ফোকাস না নিয়েই এটি টেনে সরানো যায়। বাঁ ক্লিকে আদর ও ডান ক্লিকে খাওয়ানো যায়; `/pets pet` ও `/pets feed` দিয়েও একই কাজ হয়। `/pets overlay` Rex-এর পাশে পিন করে, `/pets detach` খুলে দেয়, `/pets widget` টার্মিনাল সংস্করণ দেখায়, আর `/pets off` বন্ধ করে। ডেস্কটপ মোডে Swift কমান্ড-লাইন টুল লাগে। [পোষা সঙ্গীর গাইড](../../extensions/pet/README.md) দেখুন।

<a name="dashboard-and-private-usage"></a>

### <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> ড্যাশবোর্ড ও ব্যক্তিগত ব্যবহার

প্রথমে একবার `npm run dashboard:build` দিয়ে ড্যাশবোর্ড বিল্ড করুন, তারপর `npm run dashboard` চালিয়ে `http://127.0.0.1:8787` খুলুন। সার্ভারটি শুধু লুপব্যাকে শোনে, লোকাল সেশন লগ পড়ে এবং সম্পন্ন সেশনের জন্য pidx ব্যবহার করে। এতে সেশন, চলমান কাজ, ওয়ার্কার ও অনুমতি-সংক্রান্ত তথ্য দেখা যায়। ব্যবহার ও USD খরচের হিসাব প্রোভাইডার রেকর্ড করা ডেটার ওপর নির্ভর করে।

রিপোর্টে প্রজেক্টের পাথ ও সেশনের বিবরণ থাকতে পারে। ড্যাশবোর্ডের পোর্ট, লগ ডিরেক্টরি বা খরচের সতর্কতা বদলাতে [পরিবেশ সেটিংস](#configuration-and-refresh) দেখুন। ব্যর্থতার লোকাল রেকর্ড চালু করতে `/extension on tool-errors` দিন। এটি `.cache/errors/`-এ ব্যর্থতার ধরন ও প্রযোজ্য ক্ষেত্রে এক্সিট কোড রাখে; টুল বা প্রোভাইডারের কাঁচা পেলোড রাখে না। সক্রিয় করার পরের ব্যর্থতাগুলোই রেকর্ড হয়। বর্তমান সময় পর্যন্ত নতুন সেশনের সম্মিলিত হিসাবের জন্য চালান:

```sh
END="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
python3 scripts/pi-usage-audit/audit.py --end "$END" --fresh-only --summary-json
```

কোন সময়ের ডেটা নিতে হবে ও ব্যক্তিগত আউটপুট কীভাবে সামলাতে হবে, তা [ব্যবহার অডিট গাইডে](../../scripts/pi-usage-audit/README.md) দেখুন। রিপোর্টের সঙ্গে কাঁচা ট্রান্সক্রিপ্ট বা শংসাপত্র প্রকাশ করবেন না।

<a name="skills--subagents"></a>

### <img src="https://api.iconify.design/withicons-anime/users.svg" height="18" alt="" /> স্কিল ও সাবএজেন্ট

নির্দিষ্ট কাজের জন্য `/skill:code-reviewer` বা `/skill:systematic-debugging`-এর মতো স্কিল ব্যবহার করুন। [স্কিল সূচিতে](../../docs/skills.md) কোনটি কী কাজে লাগে তা আছে। একটি [Rex রোল](../../docs/features.md#agent-roles) বেছে নিন, যেমন `/subagents reviewer review the staged changes`, এবং ফাইলের পরিধি নির্ধারণ করুন। নিচে কয়েকটি উপলভ্য রোল দেওয়া হলো; রোলভেদে নিজস্ব টুল বা শংসাপত্র লাগতে পারে।

- রিভিউ ও যাচাই: `reviewer` সঠিকতা, `architect-reviewer` কাঠামো, `security-reviewer` বিশ্বাসের সীমানা, `verifier` গ্রহণযোগ্যতার শর্ত এবং `ui-verifier` Chrome-এ চালু UI যাচাই করে।
- বাস্তবায়ন: `worker` সাধারণ পরিবর্তন, `frontend-engineer` ফ্রন্টএন্ড, `auth-worker` প্রমাণীকরণ, `map-engineer` ম্যাপ এবং `rust-engineer` Rust নিয়ে কাজ করে।
- অনুসন্ধান: `scout` কোডের গঠন বুঝে, `build-diagnoser` বিল্ডের ত্রুটি নির্ণয় করে, `researcher` ওয়েবে খোঁজে, `sentry-triage` Sentry বিশ্লেষণ করে এবং `session-auditor` সেশনের ইতিহাস পরীক্ষা করে।
- পরিকল্পনা ও রক্ষণাবেক্ষণ: `product-manager` ব্রিফ তৈরি করে, `docs-optimizer` নির্দেশনা ও ডকুমেন্টেশন পর্যালোচনা করে, `bench-runner` মূল্যায়ন চালায় এবং `pi-mechanic` হার্নেস নিয়ে কাজ করে।

`/standup`, `/optimize-docs` ও `/update-changelog`-এর মতো পুনর্ব্যবহারযোগ্য প্রম্পটের জন্য [প্রম্পট সূচি](../../docs/features.md#prompt-templates) দেখুন। টেমপ্লেট মডেলের টার্ন শুরু করতে পারে।

স্পষ্টভাবে ডাকা হলে স্কিল নির্দিষ্ট কাজের নির্দেশনা দেয়; প্রতিটি সেশনে তাদের পূর্ণ নির্দেশনা লোড করার দরকার হয় না। ত্রুটির কারণ জানতে `/skill:systematic-debugging`, ডায়াগ্রামের জন্য `/skill:archify` এবং ডেভেলপার ডকুমেন্টেশনের জন্য `/skill:documentation-writer` ব্যবহার করুন। কিছু স্কিলের জন্য অতিরিক্ত টুল বা শংসাপত্র লাগে। পূর্ণ তালিকা ও পূর্বশর্ত [স্কিল ক্যাটালগে](../../docs/skills.md) দেখুন।

প্রম্পট টেমপ্লেট মডেলের টার্ন শুরু করে। `/critical-thinking` সমস্যার কারণ খোঁজে, `/optimize-docs` ডকুমেন্টেশন পর্যালোচনা করে, `/standup` কমিটের সারাংশ দেয়, `/ticket` প্রোডাক্ট টিকিটের খসড়া বানায়, আর `/update-changelog` পরিবর্তনের তালিকা আপডেট করে। `/issue` ইস্যু নিয়ে কাজ করে, `/issue-orchestrator` ইস্যু ও ওয়ার্কার সমন্বয় করে, এবং `/harness-watch` হার্নেসের ফিডব্যাক দেখে। `/commit-and-push` ও `/pr-merge-assist` Git বা GitHub অ্যাকশনের অনুরোধ করে। বাইরের কোনো সেবা বা Git-এ অ্যাকশন অনুমোদনের আগে টেমপ্লেট ও প্রস্তাবিত ধাপ পড়ুন।

<a name="benchmarks"></a>

## <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> বেঞ্চমার্ক

রিসোর্স চার্টের ফল স্ক্রিপ্টেড রান থেকে এসেছে। নিচের একই শর্তের কোডিং পরীক্ষায় কাজের ফল, সময় ও মডেলের আনুমানিক খরচ মাপা হয়েছে।

<a name="resource-use-across-13-published-harnesses"></a>

### <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> প্রকাশিত 13টি হার্নেসের রিসোর্স ব্যবহার

[KonghaYao-এর রিসোর্স বেঞ্চমার্ক](https://github.com/KonghaYao/harness-perf-benchmark#benchmark-results) লোকাল স্ক্রিপ্টেড প্রোভাইডার ব্যবহার করে এবং প্রসেস ট্রি থেকে নমুনা নেয়। প্রকাশিত সারিগুলো একাধিক ব্যাচ ও হোস্টের। নিচের স্ন্যাপশট 2026 সালের 19 ডিসেম্বর নেওয়া হয়েছে; এতে রিপোর্টের মেমরি একক এবং আমাদের আলাদা পরীক্ষার ফল চিহ্নিত আছে। প্রকাশিত Pi সারিটি স্টক Pi-এর। প্রকাশিত শর্তে pi-native-এর সঙ্গে এই রিসোর্স ফলগুলোর সরাসরি তুলনা করা হয়নি। প্রজেক্টের [লাইভ চার্ট](https://konghayao.github.io/harness-perf-benchmark/) আলাদাভাবে তৈরি ডেটাসেট ব্যবহার করে, তাই সেখানে হার্নেসের তালিকা ও মান এই README-তে দেওয়া স্ন্যাপশট থেকে ভিন্ন হতে পারে।

<details>
<summary>রিসোর্স ফলাফল: সংস্করণ, CU, CPU ও RSS (কম CU আগে)</summary>

| হার্নেস | সংস্করণ | CU | CPU গড় / সর্বোচ্চ | RSS গড় / সর্বোচ্চ (MiB) |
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
  <img src="../../docs/assets/benchmarks/resource-cohorts.svg" width="900" alt="পুরো রানের স্কোর, সর্বোচ্চ CPU ও সর্বোচ্চ RSS ছোট থেকে বড় সাজানো। টিল রঙে pi-native-এর আলাদা লোকাল রিপ্লে দেখানো হয়েছে। এগুলো সরাসরি একই শর্তের র‌্যাঙ্কিং নয়।">
</picture>

[ছোট স্ক্রিনের চার্ট খুলুন](../../docs/assets/benchmarks/resource-cohorts-mobile.svg)

মূল রিপোর্টে পরপর তিনটি 100-টার্নের স্ক্রিপ্টেড রান আছে; প্রতি উত্তরে প্রায় 4 KB। CPU এক কোরের হিসাবে, আর RSS-এ পুরো প্রসেস ট্রি ধরা হয়েছে। CU হলো CPU ও মেমরির সমন্বয়ে গঠিত সময়-সমাকলিত বেটা মেট্রিক। † আলাদা ব্যাচ বা হোস্ট বোঝায়। ccode-এর সর্বোচ্চ CPU মান নমুনা নেওয়ার পদ্ধতির কারণে এসেছে। [চার্টের সোর্স কোড](https://github.com/KonghaYao/harness-perf-benchmark/blob/main/scripts/perf/gen-chart-data.ts#L379-L381) RSS বাইটকে 1,048,576 দিয়ে ভাগ করে, তাই প্রকাশিত টেবিলে MB লেখা থাকলেও এখানে MiB ব্যবহার করা হয়েছে। ‡ প্রতিটি চার্টে মান ছোট থেকে বড় সাজানো। টিল রং আলাদা লোকাল রান বোঝায়, সরাসরি প্রতিযোগিতার ফল নয়।

আমাদের আলাদা [pi-native SDK রিপ্লে](../../benchmark/runs/pi-native-resource-metrics-macos-2026-12-19.md) তিনটি 100-টার্ন ট্রায়ালে **300/300** স্ক্রিপ্টেড উত্তরে পাস করেছে। মধ্যক ফল: **5.505 s** বাস্তব সময়, নমুনায় সর্বোচ্চ CPU **169.0%** (এক কোর = 100%), সর্বোচ্চ RSS **224.8 MiB** এবং নমুনা-ভিত্তিক অপরিমার্জিত CU **2.032**। অ্যাডজাস্টমেন্ট ছাড়াই নমুনা-ভিত্তিক কোর-সেকেন্ডের সঙ্গে RSS-এর সময়-সমাকলিত GiB-সেকেন্ড যোগ করে লোকাল CU গণনা হয়েছে। প্রকাশিত বেঞ্চমার্কের হোস্ট, কাজ ও নমুনা নেওয়ার পদ্ধতি আলাদা। এগুলো লোকাল পরিমাপ, লিডারবোর্ড র‌্যাঙ্ক নয়।

প্রকাশিত রিপোর্টে OpenCode v1, [Qwen Code](https://github.com/QwenLM/qwen-code) এবং [GitHub Copilot CLI](https://github.com/github/copilot-cli) ইন্টিগ্রেশন হিসেবে আছে, তবে এই টেবিলে তাদের রিসোর্স ফল দেওয়া হয়নি। [nwyin/pi-freehand](https://github.com/nwyin/pi-freehand) বা [Pi-Bolt](https://github.com/opensec-git/Pi-Bolt)-এর সঙ্গেও এখানে একই শর্তের ফল নেই।

কোডিং এজেন্টের অন্যান্য পদ্ধতি দেখতে [Aider](https://github.com/Aider-AI/aider) ও [mini-swe-agent](https://github.com/SWE-agent/mini-swe-agent) দেখুন। লিংক দুটির অর্থ এই নয় যে একই শর্তে তাদের সঙ্গে pi-native-এর বেঞ্চমার্ক চালানো হয়েছে।

<a name="matched-coding-run-pi-native-freehand-and-codex-cli"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> একই শর্তের কোডিং পরীক্ষা: pi-native, FreeHand ও Codex CLI

18 ডিসেম্বরের একই শর্তের কোডিং পরীক্ষায় নিচের প্রতিটি হার্নেসে GPT-6-Luna low effort দিয়ে 24টি ট্রায়াল চালানো হয়। সবগুলো নিজস্ব স্বাধীন যাচাইয়ে পাস করে এবং নির্ধারিত কাজের পরিধির বাইরে কোনো পরিবর্তন ধরা পড়েনি। pi-native-এ আগের একটি কনফিগারেশন চলেছিল; ঠিক কোন কমিট ছিল তা রেকর্ড করা হয়নি।

<picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/benchmarks/harness-benchmark-mobile.svg">
  <img src="../../docs/assets/benchmarks/harness-benchmark.svg" width="768" alt="একই শর্তের লাইভ বেঞ্চমার্কে তিনটি হার্নেসই 24/24 পাস করেছে। FreeHand-এর তুলনায় pi-native-এর আনক্যাশড ইনপুট ও প্রতি পাসে আনুমানিক খরচ কম, কিন্তু মোট ইনপুট বেশি। মধ্যক সময় থেকে গতির সুবিধা প্রমাণিত হয়নি।">
</picture>

পাসের হিসাবে তিনটি হার্নেস সমান। এই নমুনায় প্রতি পাসে pi-native-এর আনুমানিক খরচ ও পর্যবেক্ষিত মধ্যক সময় সবচেয়ে কম। শুধু এই সময়ের ক্রম দিয়ে পুনরাবৃত্তিযোগ্য গতির সুবিধা প্রমাণ হয় না।

pi-native ও Microsoft FreeHand-এর মধ্যক সময়ের ফারাক 0.418 s। টাস্ক-গ্রুপভিত্তিক ব্যবধান −1.258 থেকে +1.629 s। Codex ক্যাশ রাইটের আলাদা হিসাব না দেওয়ায় তার খরচের অনুমানে ঊর্ধ্বসীমা ব্যবহার করা হয়েছে। খরচগুলো সমতুল্য API দরের অনুমান, আসল বিল নয়।

**30.5%** হ্রাস শুধু আনক্যাশড ইনপুটে। Microsoft FreeHand-এর তুলনায় pi-native-এর **মোট ইনপুট 6.8% বেশি** ও **আউটপুট 7.2% বেশি** ছিল।

ট্রায়ালের বিবরণ ও অনিশ্চয়তার জন্য [একই শর্তের পরীক্ষার রিপোর্ট](../../benchmark/runs/freehand-vs-pi-compact-2026-12-18.md), অন্যান্য রানের জন্য [বেঞ্চমার্ক গাইড](../../docs/benchmarks.md), আর পুরোনো তুলনার জন্য [প্রমাণের আর্কাইভ](../../docs/historical-evidence.md) দেখুন।

<a name="search-recovery-fixture"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> সার্চ রিকভারি ফিক্সচার

দুই পদ্ধতিতেই একই ম্যাচ পাওয়া যায়। লক্ষ্য ফাইল জানা থাকলে সীমিত সার্চে ফলাফলের অতিরিক্ত পৃষ্ঠা পড়তে হয় না। চার্টে ফেরত দেওয়া বাইট দেখানো হয়েছে; প্রোভাইডার টোকেন বা RTK-এর সঙ্গে তুলনা নয়।

<picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/benchmarks/search-recovery-mobile.svg">
  <img src="../../docs/assets/benchmarks/search-recovery.svg" width="680" alt="বিস্তৃত সার্চ ও পৃষ্ঠা পড়তে দুই কলে 1,398 বাইট এসেছে। একই ম্যাচে সীমিত সার্চ এক কলে 33 বাইট দিয়েছে।">
</picture>

<a name="what-the-measurements-support"></a>

### <img src="https://api.iconify.design/withicons-anime/scale.svg" height="18" alt="" /> পরিমাপ থেকে যা বলা যায়

| দাবি | প্রমাণ |
| --- | --- |
| Microsoft FreeHand-এর সমান পাসের হার | একই শর্তের এক পরীক্ষায় প্রতিটি হার্নেসে 24/24। |
| প্রতি পাসে কম আনুমানিক খরচ ও কম আনক্যাশড টোকেন | যথাক্রমে 12.5% ও 30.5% কম; মোট ইনপুট ও আউটপুট বেশি। |
| Microsoft FreeHand-এর চেয়ে দ্রুত | প্রমাণিত নয়; সময়ের ব্যবধানের মধ্যে শূন্য আছে। |
| স্টক Pi-এর চেয়ে কম রিসোর্স ব্যবহার বা RTK-এর সমতুল্য | প্রমাণিত নয়; এখানে স্টক Pi-এর একই শর্তের রান বা RTK-এর সঙ্গে কমান্ড ধরে তুলনা নেই। |

<a name="local-checks-and-published-resource-measurements"></a>

### <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> লোকাল পরীক্ষা ও প্রকাশিত রিসোর্স পরিমাপ

[CLI স্টার্টআপ ও রিসোর্স চার্ট](../../docs/benchmarks.md#offline-startup-and-scripted-tasks)

লোকাল `--help` পরীক্ষায় প্রতি শর্তে 20টি রান ছিল; কোনো সেশন খোলা বা মডেল কল করা হয়নি। আলাদা স্ক্রিপ্টেড পড়া, সম্পাদনা ও টেস্ট ফিক্সচারে Pi ও Claude Code উভয়েই 27/27 পাস করেছে। ওই ফিক্সচারে প্রসেসপ্রতি Pi-এর প্রায় 439–443 ms এবং Claude-এর প্রায় 149–150 ms লেগেছে। তাদের ট্রান্সপোর্ট ও টুল আলাদা ছিল। Claude-এর প্রসেস সময়ের মধ্যক কম, কিন্তু তিনটি ফিক্সচারেই Pi কম বাইট ফেরত দিয়েছে। আলাদা ব্যাচে [Oh My Pi](https://github.com/can1357/oh-my-pi) 15/15 পাস করেছে; এতে Pi-এর সঙ্গে গতির তুলনা স্থির হয় না। আগের নির্দিষ্ট এডিট-রিকভারি ফিক্সচারে Pi কম টেক্সট ফেরত দিয়েছে। তবে Oh My Pi অস্পষ্ট সম্পাদনাটি করতে পেরেছিল, যেখানে Pi পাশের অ্যাঙ্কর না দেওয়া পর্যন্ত তা প্রত্যাখ্যান করেছিল। সংস্করণ ও সীমার জন্য [স্কোরকার্ড](../../benchmark/competitor-scorecard.md) দেখুন।

ঠান্ডা স্টার্টে শুধু `--help`-এর মধ্যক সময়: Oh My Pi 13.5 ms, Codex CLI 16.8 ms, এবং Pi 146.4 ms। এই স্টার্টআপ পরীক্ষায় সেশন খোলা বা Pi এক্সটেনশন লোড করা হয়নি; তাই কোডিং কাজে কে দ্রুত তা বলে না। নতুন কম্পাইল ক্যাশ দিয়ে আলাদা এক স্টার্টআপ পরীক্ষায় Pi-এর বিল্ট-ইন টুলে 195.1 ms, আর নেটিভ র‌্যাপারে 253.2 ms লেগেছে। ওই পুরোনো র‌্যাপারের পরীক্ষা বর্তমান Superbash প্রোফাইলের পরিমাপ নয়।

বেঞ্চমার্ক চার্ট আবার তৈরি করতে `python3 scripts/render-harness-comparison.py` চালান। আর্কিটেকচার ও আর্কাইভের ডায়াগ্রামে একই থিম দিতে `python3 scripts/theme-doc-diagrams.py` চালান।

<a name="architecture"></a>

## <img src="https://api.iconify.design/withicons-anime/layers.svg" height="18" alt="" /> আর্কিটেকচার

রিপোজিটরির কনফিগারেশন Pi-এর বিল্ট-ইন read, write, edit ও Bash টুল বাদ দেয়। [Superbash এক্সটেনশন](../../extensions/superbash/index.ts) Pi-এর টুল ইন্টারফেস সামলায় এবং এক্সিকিউশন [Rust ওয়ার্কারকে](../../rust-tools/superbash/) দেয়। ঐচ্ছিক টুল Chrome ও Rex-এর মতো আলাদা প্রসেসের সঙ্গে সংযোগ করতে পারে। ইন্টিগ্রেশন স্তরের জন্য [এক্সটেনশন ক্যাটালগ](../../extensions/README.md), আর কোন কম্পোনেন্টের কী পরীক্ষা আছে তা দেখতে [টেস্ট সূচি](../../tests/README.md) দেখুন।

<picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/architecture/pi-native-mobile.svg">
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/assets/architecture/pi-native-dark.svg">
  <img src="../../docs/assets/architecture/pi-native-light.svg" width="700" alt="Pi থেকে শেল কল Superbash এক্সটেনশন ও Rust ওয়ার্কার দিয়ে লোকাল শেলে যায়। ফল হিসেবে প্রিভিউ ও স্ট্যাটাস আসে; সংরক্ষণ হলে রিকভারি ফাইলও থাকে। ব্রাউজার, pidx ও Rex প্রয়োজনে লোড হয়।">
</picture>

- **যা Pi-এর নিয়ন্ত্রণে থাকে।** প্রোভাইডার নির্বাচন, সেশন ও প্রজেক্ট কনটেক্সট Pi-ই সামলায়। লোকাল কমান্ড কীভাবে চলে ও কতটা আউটপুট মডেলে যায়, Superbash কেবল সেটিই বদলায়; Pi-এর মডেল লুপ প্রতিস্থাপন করে না।
- **আউটপুট কাটা পড়লে কী করবেন।** Superbash কমান্ডের এক্সিট স্ট্যাটাস প্রিভিউ থেকে আলাদা রাখে। বড় বিল্ডের প্রিভিউতে ত্রুটির লাইন না থাকলে এবং ফলাফলে রিকভারি পাথ দেওয়া থাকলে, বিল্ড আবার চালানোর বদলে সংরক্ষিত লগে খুঁজুন বা পৃষ্ঠা ধরে পড়ুন। প্রিভিউ পূর্ণ লগ নয়।
- **যা প্রয়োজনে লোড হয়।** কোনো এক্সটেনশন ইনস্টল আছে বা স্ল্যাশ কমান্ড দেখা যাচ্ছে মানেই তার টুল স্কিমা মডেলের কনটেক্সটে আছে, তা নয়। `/extension list` দিয়ে উপলভ্য এক্সটেনশন দেখুন এবং কাজের জন্য প্রয়োজনীয়টি লোড করুন। ঐচ্ছিক টুলগুলো লোকাল শেলকে স্যান্ডবক্সে পরিণত করে না।

<a name="reference"></a>

## <img src="https://api.iconify.design/withicons-anime/book-open.svg" height="18" alt="" /> রেফারেন্স

<a name="reusable-scripts"></a>

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> পুনর্ব্যবহারযোগ্য স্ক্রিপ্ট

চেকআউট থেকে `npm run workflow -- help` অথবা অন্য রিপোজিটরি থেকে `node "$HOME/.pi/agent/scripts/workflow.mjs" help` চালান। ইন্টার‌্যাক্টিভ `/workflow` লোকাল শর্টকাট দেখায়। যেমন, `/workflow review summary` ওয়ার্কিং ট্রির পরিবর্তনের সংখ্যা দেখায়, আর `/workflow check whitespace` Git-এ ট্র্যাক করা পরিবর্তনের হোয়াইটস্পেস যাচাই করে। সীমিত প্যাচ প্রিভিউতে কিছু লাইন বাদ পড়তে পারে; প্রয়োজনে নির্দিষ্ট পাথের পুরো Git diff দেখুন।

```sh
node scripts/workflow.mjs catalog
npm run release:prep -- summary v1.83.0 HEAD
node scripts/session-cost.mjs --help
```

নিজের রিপোজিটরির রিলিজের প্রকৃত বেস বেছে নিন। রিলিজ প্রস্তুতির স্ক্রিপ্ট লোকাল ইতিহাসের সারাংশ বানায়। আর্গুমেন্ট, আউটপুটের সীমা ও যাচাই জানতে [পুনর্ব্যবহারযোগ্য স্ক্রিপ্ট](../../docs/workflows.md) দেখুন।

<a name="configuration-and-refresh"></a>

### <img src="https://api.iconify.design/withicons-anime/key.svg" height="18" alt="" /> কনফিগারেশন ও রিফ্রেশ

Husky-এর merge ও rewrite hook প্রয়োজনে ডিপেন্ডেন্সি ও নেটিভ বিল্ড রিফ্রেশ করতে `scripts/after-pull.sh` চালায়। `git pull`-এ পরিবর্তন না এলেও সেটআপ মেরামত করতে হলে সরাসরি `sh scripts/after-pull.sh` চালান। স্বয়ংক্রিয় মেরামত ঐচ্ছিক। `/extension on self-heal` দিয়ে লোড করুন এবং শেলের কনফিগারেশন ও নেটিভ লিংক সিঙ্ক করার আগে সম্মতির বার্তাটি পড়ুন।

| সেটিং | কাজ |
| --- | --- |
| `PI_CODING_AGENT_DIR` | Pi এজেন্টের কনফিগারেশন ডিরেক্টরি |
| `SUPERBASH_BIN` | আলাদা পরীক্ষায় শেল বাইনারি বদলে ব্যবহার |
| `PI_PIDX_BIN`, `PI_PIDX_MAX_INLINE` | ইনডেক্স বাইনারি বাছাই বা সরাসরি ফেরত দেওয়া আউটপুটের সীমা |
| `PI_SUBAGENT_MAX_CONCURRENT` | একই সময়ে চলতে পারা ওয়ার্কারের সংখ্যা |
| `PI_SUBAGENT_MAX_AUTO_RESUMES` | সাময়িক ত্রুটির পর ওয়ার্কার পুনরায় চালানোর সীমা |
| `HANDOFF_TURN_LIMIT` | কত টার্ন পর হ্যান্ডঅফের প্রস্তাব আসবে |
| `PI_MANAGED_INSTALL_ROOT` | হোস্ট প্যাকেজ লিংক করার সময় ম্যানেজড Pi রিলিজের অবস্থান |
| `PI_DASH_PORT` | ড্যাশবোর্ডের লুপব্যাক পোর্ট |
| `PI_DASH_SESSIONS_DIR` | ড্যাশবোর্ড যে সেশন ডিরেক্টরি ইনডেক্স করে |
| `PI_DASH_SESSION_BUDGET` | সেশনপ্রতি USD সতর্কতার সীমা; শূন্যে সতর্কতা বন্ধ |

Pi শেল কমান্ডে `PI_SESSION_ID`, `PI_SESSION_FILE`, `PI_PROVIDER`, `PI_MODEL` ও `PI_REASONING_LEVEL` দিয়ে সেশনের পরিচয় ও মডেলের তথ্য পাঠায়। অতিরিক্ত সেটিংস ও নিয়মের ডিফল্ট [এক্সটেনশন গাইডে](../../extensions/README.md) আছে।

<a name="how-you-can-help"></a>

### <img src="https://api.iconify.design/withicons-anime/handshake.svg" height="18" alt="" /> যেভাবে অবদান রাখতে পারেন

নিজের প্ল্যাটফর্মে অফলাইন পরীক্ষা চালান, সেটআপ ব্যর্থ হলে `pidoc`-এর আউটপুটসহ জানান, অথবা স্বাধীন সঠিকতা যাচাইসহ একই শর্তের বেঞ্চমার্ক প্রস্তাব করুন। ডকুমেন্টেশন ও স্কিল সংশোধনেও অবদান রাখতে পারেন। [অবদান রাখার নিয়ম](../../CONTRIBUTING.md), [আচরণবিধি](../../CODE_OF_CONDUCT.md) ও [নিরাপত্তা সমস্যা জানানোর পদ্ধতি](../../SECURITY.md) দেখুন।

<a name="docs"></a>

### <img src="https://api.iconify.design/withicons-anime/book-open.svg" height="18" alt="" /> ডকুমেন্টেশন

- [নেটিভ টুল](../../docs/native-tools.md) ও [Superbash এক্সিকিউশন](../../docs/native/superbash.md)
- [স্কিল](../../docs/skills.md), [এজেন্ট রোল ও প্রম্পট](../../docs/features.md)
- [সাবএজেন্ট পরিচালনা](../../docs/subagent-orchestration.md)
- [ডিজাইনের নিয়ম](../../rules/design-rules.md) ও [হার্নেস ইঞ্জিনিয়ারিং স্কিল](../../skills/harness-engineer/SKILL.md)
- [ডেভেলপমেন্ট](../../docs/development.md), [এক্সটেনশন ক্যাটালগ](../../extensions/README.md) ও [পরিবর্তনের তালিকা](../../CHANGELOG.md)
- [বেঞ্চমার্ক পদ্ধতি ও ফলাফল](../../docs/benchmarks.md)

<a name="verification"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> যাচাই

ইনস্টলেশন যাচাই করতে [দ্রুত শুরু](#quick-start) দেখুন। মডেল না চালিয়ে শেলের আউটপুট পরীক্ষা পুনরাবৃত্তি করতে [প্রথম কাজ](#first-task) দেখুন। বাকি ফিক্সচারের তালিকা [অফলাইন যাচাইয়ে](../../benchmark/README.md) আছে।

<a name="development"></a>

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> ডেভেলপমেন্ট

```sh
npm run typecheck
npm run lint:agents
npm run doc:check
npm test
npm run dashboard:build
```

`npm run check` একসঙ্গে এই পরীক্ষাগুলো চালায়। `npm run doc:check` চালায় Docheck, কনটেক্সট বাজেট পরীক্ষা ও প্রম্পট অডিট। Rust-এ পরিবর্তনের জন্য `cargo test --manifest-path rust-tools/Cargo.toml --locked` চালান। ওয়ার্কস্পেস, Pi আপগ্রেডের পূর্বযাচাই ও প্ল্যাটফর্মের পূর্বশর্ত [ডেভেলপমেন্ট গাইডে](../../docs/development.md) আছে। [অবদান রাখার নিয়ম](../../CONTRIBUTING.md) ও [MIT লাইসেন্স](../../LICENSE) দেখুন।

<a name="license"></a>

### <img src="https://api.iconify.design/withicons-anime/scale.svg" height="18" alt="" /> লাইসেন্স

[MIT](../../LICENSE) © nurmdrafi

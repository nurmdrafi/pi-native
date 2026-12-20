#!/usr/bin/env python3
"""Offline, macOS-only comparison of Pi, pi-native and an installed Codex CLI."""
import argparse
import ctypes
import hashlib
import http.server
import json
import os
from pathlib import Path
import platform
import resource
import runpy
import shutil
import statistics
import subprocess
import tempfile
import threading
import time

ROOT = Path(__file__).resolve().parents[1]
SAMPLER = runpy.run_path(str(ROOT / "benchmark/freehand-process-tree.py"))
REVISION = "e89a895a27a6634bded08f93c886b1a70bb15d63"
ARCHIVE_SHA256 = "6d3b3085850a08599f2460fb579252e7aa9aecd12150d4ddc25262a0b77ee574"
COMMANDS = [f"echo long-run-tick-{i}" if i % 4 == 1 else
            "pwd" if i % 4 == 2 else "ls -la" if i % 4 == 3 else "ls"
            for i in range(1, 101)]


def body(i):
    # Port of scripts/perf/markdown.ts at REVISION. Preserve UTF-8 byte
    # accounting and block boundaries, including mixed scripts and emoji.
    heading = f"## 第 {i} 轮工作记录"
    parts, size, n = [heading, ""], len(heading.encode()), 0
    while size < 4096:
        n += 1
        seed = i * 1000 + n
        block = "\n".join([
            f"## 片段 {seed} — Perf Block", "",
            "这一段用于压测渲染与流式解析：中文与 English words 混排，内含 `inline code`、",
            f"数字 {seed * 1234567}、以及全角标点（，。！）与 emoji 🚀 之类的高位字符。",
            "重复的段落文本用来把单条响应撑到目标体积，模拟真实长报告的输出形态。", "",
            "- 列表项 A：覆盖无序列表的行内样式与缩进计算；",
            "- 列表项 B：覆盖 `code`、**粗体**、*斜体* 混排；",
            "- 列表项 C：覆盖较长的一行文本，用来触发折行与宽度计算，让渲染路径有稳定负载。", "",
            "1. 有序项一：编号渲染；", "2. 有序项二：与无序列表交替出现；", "",
            "> 引用块：把一段说明放进 blockquote，检查前缀符号与折行缩进的处理。", "",
            "```ts", f"// 片段 {seed}：代码块要高亮、要折行，也要参与流式解析",
            f"export function tick{seed}(i: number): number {{", "    return i * 2;", "}", "```", "",
            "| 指标 | 数值 | 说明 |", "| --- | ---: | --- |",
            f"| tick | {seed} | 采样序号 |", f"| cpu | {(seed * 7) % 100}% | 单核口径 |",
            f"| rss | {(seed * 13) % 512}MB | 常驻内存 |", "",
            "[链接](https://example.com/perf) 与 **粗体**、*斜体*、~~删除线~~ 收尾。", "",
        ])
        parts.append(block)
        size += len(block.encode())
    return "\n".join(parts)


def find_tools(items):
    for item in items or []:
        if isinstance(item, dict):
            if "name" in item:
                yield item
            yield from find_tools(item.get("tools"))


class Mock(http.server.BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_POST(self):
        try:
            request = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            state = self.server.state
            index = state["requests"]
            if index == 0:
                state["first_request_at"] = time.monotonic()
            state["requests"] += 1
            if index > 100:
                raise ValueError("unexpected extra request")
            if index:
                if self.path.endswith("/chat/completions"):
                    results = [m.get("content", "") for m in request.get("messages", [])
                               if m.get("role") == "tool"]
                else:
                    results = [m.get("output", "") for m in request.get("input", [])
                               if isinstance(m, dict) and m.get("type") in ("function_call_output", "custom_tool_call_output")]
                if len(results) != index:
                    raise ValueError(f"expected {index} tool results, got {len(results)}")
                expected = (f"long-run-tick-{index}" if index % 4 == 1 else
                            "project" if index % 4 == 2 else
                            "fixture.txt")
                if expected not in json.dumps(results[-1]):
                    raise ValueError(f"missing result marker {expected}: {str(results[-1])[:500]}")
                state["verified"] += 1
            text = body(index + 1) if index < 100 else "Task complete."
            command = COMMANDS[index] if index < 100 else None
            if self.path.endswith("/chat/completions"):
                name = "superbash" if state["native"] else "bash"
                if command and not any(t.get("function", {}).get("name") == name
                                       for t in request.get("tools", [])):
                    raise ValueError(f"missing {name}")
                call = {"index": 0, "id": f"call_{index}", "type": "function",
                        "function": {"name": name, "arguments": json.dumps({"command": command})}}
                delta = {"role": "assistant", "content": text}
                if command:
                    delta["tool_calls"] = [call]
                base = {"id": f"resp_{index}", "object": "chat.completion.chunk",
                        "created": int(time.time()), "model": "llm-mock"}
                frames = [dict(base, choices=[{"index": 0, "delta": delta, "finish_reason": None}]),
                          dict(base, choices=[{"index": 0, "delta": {},
                                               "finish_reason": "tool_calls" if command else "stop"}])]
                payload = "".join("data: " + json.dumps(frame) + "\n\n" for frame in frames) + "data: [DONE]\n\n"
            elif self.path.endswith("/responses"):
                tools = list(find_tools(request.get("tools")))
                for entry in request.get("input", []):
                    if isinstance(entry, dict) and entry.get("type") == "additional_tools":
                        tools.extend(find_tools(entry.get("tools")))
                names = {t["name"]: t for t in tools}
                name = next((n for n in ("exec_command", "shell_command", "shell", "exec") if n in names), None)
                if command and not name:
                    raise ValueError("no shell tool: " + repr(list(names)))
                items = [{"type": "message", "id": f"msg_{index}", "status": "completed",
                          "role": "assistant", "content": [{"type": "output_text", "text": text, "annotations": []}]}]
                if command:
                    kind = names[name].get("type")
                    args = ({"cmd": command} if name == "exec_command" else
                            {"command": ["/bin/sh", "-c", command]} if name == "shell" else {"command": command})
                    item = {"type": "custom_tool_call" if kind == "custom" else "function_call",
                            "id": f"fc_{index}", "call_id": f"call_{index}", "name": name}
                    if kind == "custom":
                        item["input"] = f"const r = await tools.exec_command({{cmd: {json.dumps(command)}}}); text(r.output);"
                    else:
                        item["arguments"] = json.dumps(args)
                    items.append(item)
                skeleton = {"id": f"resp_{index}", "object": "response", "created_at": int(time.time()),
                            "status": "in_progress", "model": "llm-mock", "output": [], "usage": None}
                events = [("response.created", {"response": skeleton}),
                          ("response.in_progress", {"response": skeleton})]
                for n, item in enumerate(items):
                    opened = dict(item)
                    if item["type"] == "message":
                        opened["content"] = []
                    elif item["type"] == "function_call":
                        opened["arguments"] = ""
                    else:
                        opened["input"] = ""
                    events.append(("response.output_item.added", {"output_index": n, "item": opened}))
                    common = {"item_id": item["id"], "output_index": n}
                    if item["type"] == "message":
                        part = item["content"][0]
                        events.extend([
                            ("response.content_part.added", dict(common, content_index=0, part=dict(part, text=""))),
                            ("response.output_text.delta", dict(common, content_index=0, delta=text, logprobs=[])),
                            ("response.output_text.done", dict(common, content_index=0, text=text, logprobs=[])),
                            ("response.content_part.done", dict(common, content_index=0, part=part))])
                    else:
                        custom = item["type"] == "custom_tool_call"
                        key = "input" if custom else "arguments"
                        prefix = "response.custom_tool_call_input" if custom else "response.function_call_arguments"
                        events.append((prefix + ".delta", dict(common, delta=item[key])))
                        events.append((prefix + ".done", dict(common, **{key: item[key], "name": name})))
                    events.append(("response.output_item.done", {"output_index": n, "item": item}))
                completed = dict(skeleton, status="completed", output=items,
                                 usage={"input_tokens": 100, "output_tokens": 100, "total_tokens": 200})
                events.append(("response.completed", {"response": completed}))
                payload = "".join(f"event: {kind}\ndata: " + json.dumps(dict(data, type=kind, sequence_number=n)) + "\n\n"
                                  for n, (kind, data) in enumerate(events))
            else:
                raise ValueError("unexpected endpoint " + self.path)
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()
            self.wfile.write(payload.encode())
            if index == 100:
                state["last_response_at"] = time.monotonic()
        except Exception as error:
            self.server.state["error"] = str(error)
            self.send_error(400, str(error)[:100])


def one_run(server, arm, work, pi, codex, node, libproc, tick):
    work.mkdir()
    profile = work / "profile"
    profile.mkdir()
    cwd = work / "project"
    cwd.mkdir()
    (cwd / "fixture.txt").write_text("offline fixture\n")
    port = server.server_address[1]
    cache = work.parent / ("cache-" + arm)
    cache.mkdir(exist_ok=True)
    models = {"providers": {"llm-mock": {"name": "llm-mock",
        "baseUrl": f"http://127.0.0.1:{port}/v1", "api": "openai-completions", "apiKey": "mock-key",
        "models": [{"id": "llm-mock", "name": "llm-mock", "reasoning": False, "input": ["text"],
                    "contextWindow": 1000000, "maxTokens": 16384,
                    "cost": dict(input=0, output=0, cacheRead=0, cacheWrite=0)}]}}}
    (profile / "models.json").write_text(json.dumps(models))
    env = {"PATH": f"{Path(node).parent}:/opt/homebrew/bin:/usr/bin:/bin", "HOME": str(work),
           "TMPDIR": str(cache), "PI_CODING_AGENT_DIR": str(profile), "PI_OFFLINE": "1",
           "LLM_MOCK_API_KEY": "mock-key", "NO_PROXY": "127.0.0.1,localhost",
           "HTTPS_PROXY": "http://127.0.0.1:9", "HTTP_PROXY": "http://127.0.0.1:9"}
    native = arm in ("native", "superbash-only") or arm.startswith("native-minus-")
    if arm == "codex":
        (profile / "config.toml").write_text(f'''model = "llm-mock"
model_provider = "llm-mock"
[model_providers.llm-mock]
name = "llm-mock"
base_url = "http://127.0.0.1:{port}/v1"
wire_api = "responses"
env_key = "LLM_MOCK_API_KEY"
requires_openai_auth = false
request_max_retries = 0
stream_max_retries = 0
''')
        env["CODEX_HOME"] = str(profile)
        command = [codex, "exec", "--skip-git-repo-check", "-s", "read-only", "--ephemeral",
                   "Run the scripted read-only checks."]
    else:
        flags = ["--no-extensions", "--no-skills", "--no-prompt-templates", "--no-context-files"]
        if native:
            settings = json.loads((ROOT / "settings.json").read_text())
            settings["packages"] = []
            if arm == "superbash-only":
                settings["extensions"] = [rule for rule in settings["extensions"]
                                          if not rule.startswith("+") or rule == "+extensions/superbash/index.ts"]
            elif arm.startswith("native-minus-"):
                excluded = "+extensions/" + arm.removeprefix("native-minus-") + "/index.ts"
                settings["extensions"].remove(excluded)
            for name in ("extensions", "skills", "prompts", "AGENTS.md"):
                (profile / name).symlink_to(ROOT / name)
            (profile / "settings.json").write_text(json.dumps(settings))
            env["SUPERBASH_BIN"] = str(ROOT / "bin/superbash")
            flags = []
        command = [node, pi, "-p", "Run the scripted read-only checks.", "--model", "llm-mock/llm-mock",
                   "--no-session", *flags]
    server.state = {"requests": 0, "verified": 0, "native": native}
    # Codex applies its own read-only sandbox to tool commands. Nesting
    # sandbox-exec prevents that sandbox from initializing on macOS.
    # Its sole configured provider is loopback; external proxies point to port 9.
    policy = '(version 1)(allow default)(deny network*)(allow network-outbound (remote ip "localhost:*"))'
    with tempfile.TemporaryFile() as out, tempfile.TemporaryFile() as err:
        start = time.monotonic()
        before = resource.getrusage(resource.RUSAGE_CHILDREN)
        launch = command if arm == "codex" else ["/usr/bin/sandbox-exec", "-p", policy, *command]
        proc = subprocess.Popen(launch,
                                cwd=cwd, env=env, stdout=out, stderr=err)
        counters, samples, rates, trace = {}, [], [], []
        previous = None
        try:
            while proc.poll() is None:
                now = time.monotonic()
                if now - start > 180:
                    raise TimeoutError(arm)
                rss, count, _ = SAMPLER["process_tree"](proc.pid, libproc, counters, tick)
                cpu = sum(counters.values())
                if previous:
                    rates.append(100 * max(0, cpu - previous[1]) / (now - previous[0]))
                if rss:
                    samples.append((now - start, rss, count))
                    trace.append({"elapsed_s": round(now - start, 6), "tree_rss_bytes": rss,
                                  "processes": count, "observed_cpu_s": round(cpu, 6),
                                  "cpu_pct": round(rates[-1], 2) if rates else None})
                previous = now, cpu
                time.sleep(0.1)
        finally:
            if proc.poll() is None:
                proc.kill()
                proc.wait()
        elapsed = time.monotonic() - start
        after = resource.getrusage(resource.RUSAGE_CHILDREN)
        err.seek(0)
        if proc.returncode or server.state.get("error") or server.state["requests"] != 101 or server.state["verified"] != 100:
            raise RuntimeError(f"{arm}: exit={proc.returncode}, mock={server.state}, stderr={err.read()[-2500:]!r}")
        cpu = max(sum(counters.values()), after.ru_utime + after.ru_stime - before.ru_utime - before.ru_stime)
        memory_area = sum((a[1] + b[1]) / 2 * (b[0] - a[0]) for a, b in zip(samples, samples[1:])) / 2**30
        first_request = server.state["first_request_at"]
        last_response = server.state["last_response_at"]
        return {"elapsed_s": round(elapsed, 4), "start_to_first_request_s": round(first_request - start, 4),
                "request_replay_s": round(last_response - first_request, 4),
                "last_response_to_exit_s": round(max(0, start + elapsed - last_response), 4),
                "cpu_core_s": round(cpu, 4),
                "rss_gib_s": round(memory_area, 4), "cu": round(cpu + memory_area, 4),
                "peak_cpu_pct": round(max(rates), 2), "peak_rss_mib": round(max(s[1] for s in samples) / 2**20, 2),
                "requests": server.state["requests"], "verified_results": server.state["verified"],
                "samples": len(samples), "trace": trace}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--trials", type=int, default=3, choices=range(1, 6))
    parser.add_argument("--codex", default=shutil.which("codex"))
    explicit = json.loads((ROOT / "settings.json").read_text())["extensions"]
    isolated = ["native-minus-" + part.split("/")[1] for part in explicit
                if part.startswith("+extensions/") and part.endswith("/index.ts")
                and part != "+extensions/superbash/index.ts"]
    parser.add_argument("--arms", nargs="+", choices=["stock", "native", "superbash-only", "codex", *isolated],
                        help="native-minus-NAME drops one extension from the disposable benchmark profile only")
    opts = parser.parse_args()
    if platform.system() != "Darwin":
        parser.error("macOS required")
    node = str(Path(shutil.which("node")).resolve())
    pi = str((ROOT / "node_modules/.bin/pi").resolve())
    libproc = ctypes.CDLL("/usr/lib/libproc.dylib")
    libproc.proc_pid_rusage.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_void_p]
    tick = SAMPLER["tick_seconds"]()
    server = http.server.HTTPServer(("127.0.0.1", 0), Mock)
    server.state = {}
    threading.Thread(target=server.serve_forever, daemon=True).start()
    arms = opts.arms or (["stock", "native"] + (["codex"] if opts.codex else []))
    if len(set(arms)) != len(arms):
        parser.error("benchmark arms must be unique")
    if "codex" in arms and not opts.codex:
        parser.error("Codex executable required")
    results = {arm: [] for arm in arms}
    try:
        with tempfile.TemporaryDirectory(prefix="pi-native-compare-") as tmp:
            for arm in arms:
                one_run(server, arm, Path(tmp) / f"{arm}-warmup", pi, opts.codex, node, libproc, tick)
            for trial in range(opts.trials):
                order = arms[trial % len(arms):] + arms[:trial % len(arms)]
                for arm in order:
                    results[arm].append(one_run(server, arm, Path(tmp) / f"{arm}-{trial}",
                                                pi, opts.codex, node, libproc, tick))
    finally:
        server.shutdown()
        server.server_close()
    versions = {"node": subprocess.check_output([node, "--version"], text=True).strip(),
                "pi": subprocess.check_output([node, pi, "--version"], text=True).strip()}
    if opts.codex:
        versions["codex"] = subprocess.check_output([opts.codex, "--version"], text=True).strip()
    digest = lambda path: hashlib.sha256(Path(path).read_bytes()).hexdigest()
    print(json.dumps({"upstream_revision": REVISION, "upstream_archive_sha256": ARCHIVE_SHA256,
                      "checkout_revision": subprocess.check_output(["git", "-C", ROOT, "rev-parse", "HEAD"], text=True).strip(),
                      "pi_entry_sha256": digest(pi), "settings_sha256": digest(ROOT / "settings.json"),
                      "superbash_sha256": digest(ROOT / "bin/superbash"),
                      "platform": platform.platform(), "versions": versions, "sampling_ms": 100,
                      "workload": "100 turns, upstream UTF-8 markdown blocks targeting 4096 bytes per turn; one warmup per arm",
                      "configuration": ("native omits external packages; superbash-only additionally disables other explicit extension opt-ins; "
                                        "native-minus-NAME omits that one extension; stock has no extensions; fresh homes, per-arm warm TMPDIR; Codex read-only"),
                      "cpu_note": "max of sampled cumulative and reaped child CPU; peak CPU sampled",
                      "trials": results, "medians": {arm: {key: statistics.median(row[key] for row in rows)
                          for key in rows[0] if key != "trace"} for arm, rows in results.items()}}, indent=2))


if __name__ == "__main__":
    main()

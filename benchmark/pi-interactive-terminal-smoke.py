#!/usr/bin/env python3
"""Exercise Superbash in the real interactive Pi launcher with networking denied."""
import argparse
import errno
import fcntl
import json
import os
from pathlib import Path
import pty
import re
import select
import shutil
import struct
import subprocess
import tempfile
import termios
import time

ROOT = Path(__file__).resolve().parents[1]
NO_NETWORK = "(version 1)(allow default)(deny network*)"
PROVIDER = r"""
import {createAssistantMessageEventStream} from "__AI__";
import {writeFileSync} from "node:fs";
export default function(pi) {
 let terminalContext;
 const cost={input:0,output:0,cacheRead:0,cacheWrite:0,total:0};
 const cases={
  quick:[{command:"printf 'QUICK_%s\\n' OK"}],
  slow:[{command:"printf 'SLOW_%s\\n' FIRST; sleep 0.6; printf 'SLOW_%s\\n' LAST"}],
  fail:[{command:"printf 'FAIL_%s\\n' DIAGNOSTIC >&2; exit 7"}],
  expand:[{command:"printf 'EXP_%02d\\n' 1 2 3 4 5 6 7 8 9 10 11 12"}],
  background:[{command:"sleep 5",waitMs:0},{action:"status"},{action:"cancel"},{action:"status"}],
  finished:[{command:"sleep 0.3",waitMs:0},{action:"status",waitMs:2000},{action:"status"}],
  contradiction:[{command:"sleep 0.2; rg -n 'Map.test.tsx|Test Files|Tests ' "+process.env.PI_SMOKE_RECOVERY+" | cut -c1-200 | tail -13; git diff --cached --check; git log -1 --oneline"}],
  trace:[{command:"sh react-fixture.sh",waitMs:0},{action:"status",waitMs:200},{action:"status"},
   {action:"status",waitMs:600},{action:"status",waitMs:2000},{action:"status"}],
  inspect:[{command:"printf 'SCRIPT_ORIGINAL\\n'\n"+Array.from({length:20},(_,i)=>"# SUBMITTED_"+i+"\n").join("")+"sleep 0.3\nprintf 'SCRIPT_DONE\\n'",waitMs:0},{action:"status",waitMs:1500}],
  concurrent:[{command:"sleep 2; printf CONCURRENT_A",waitMs:0},{command:"sleep 3; printf CONCURRENT_B",waitMs:0},
   {action:"status"},{action:"cancel"},{action:"status",waitMs:3000},{action:"status"}],
  quiet:[{command:"sleep 5",waitMs:0},{action:"status"},{action:"status"},{action:"cancel"},{action:"status"}]
 };
 pi.on("session_start",(_e,ctx)=>{terminalContext=ctx;ctx.ui.notify("SMOKE_READY","info");});
 pi.registerProvider("smoke",{api:"smoke",baseUrl:"http://127.0.0.1:1",apiKey:"offline",
  models:[{id:"local",name:"local",input:["text"],cost,contextWindow:32000,maxTokens:100,reasoning:false}],
  streamSimple(m,{messages}){
   const u=messages.findLastIndex(x=>x.role==="user");
   const user=messages[u]; const name=typeof user.content==="string"?user.content:user.content[0].text;
   if(!Object.hasOwn(cases,name)) throw Error("Unexpected scenario "+name);
   const results=messages.slice(u+1).filter(x=>x.role==="toolResult");
   const texts=results.map(x=>x.content.filter(c=>c.type==="text").map(c=>c.text).join("\n"));
   if(process.env.PI_SMOKE_RECEIPTS) writeFileSync(process.env.PI_SMOKE_RECEIPTS+"-"+name+".json",JSON.stringify(results));
   if(name==="fail" && results.length && (!results[0].isError || !texts[0].includes("code 7") || !texts[0].includes("FAIL_DIAGNOSTIC")))
     throw Error("Failure receipt mismatch");
   if(name!=="fail" && results.some((x,i)=>x.isError &&
      !((name==="background"||name==="quiet"||name==="concurrent") && /: (cancelled|cancelling)/.test(texts[i])) &&
      !(name==="trace" && /: failed/.test(texts[i]))))
     throw Error("Tool failed: "+JSON.stringify(texts));
   if(name==="slow" && results.length && !texts[0].includes("SLOW_LAST")) throw Error("Missing tail");
   if((name==="background"||name==="finished") && results.length){
    if(!/Job [0-9a-f-]{36}:/.test(texts[0])) throw Error("Missing job ID: "+JSON.stringify(texts));
    if(name==="background" && results.length>=2 && !texts[1].includes("running")) throw Error("Job was not running");
    if(name==="background" && results.length>=3 && !/cancel/.test(texts[2])) throw Error("Cancel failed");
    if(name==="background" && results.length>=4 && !texts[3].includes("cancelled")) throw Error("Job was not cancelled");
    if(name==="finished" && results.length>=2 && !texts[1].includes("finished")) throw Error("Job did not finish");
   }
   const i=results.length, done=i===cases[name].length;
   const id=texts[name==="concurrent" && (i===3||i===5)?1:0]?.match(/Job ([0-9a-f-]{36}):/)?.[1];
   const args=done?null:{...cases[name][i],...(cases[name][i].action?{command:id}:{})};
   const content=done?{type:"text",text:"SMOKE_PASS_"+name}:{type:"toolCall",id:name+"-"+i,name:"superbash",arguments:args};
   const reason=done?"stop":"toolUse";
   const message={role:"assistant",content:[content],stopReason:reason,provider:m.provider,model:m.id,api:m.api,
    timestamp:Date.now(),usage:{input:0,output:0,cacheRead:0,cacheWrite:0,totalTokens:0,cost}};
   const s=createAssistantMessageEventStream();
   const publish=()=>{
    s.push({type:"start",partial:{...message,content:[]}});
    if(done){s.push({type:"text_start",contentIndex:0,partial:message});s.push({type:"text_end",contentIndex:0,content:content.text,partial:message});}
    else{s.push({type:"toolcall_start",contentIndex:0,partial:message});s.push({type:"toolcall_end",contentIndex:0,toolCall:content,partial:message});}
   };
   const finish=()=>{s.push({type:"done",reason,message});s.end();};
   if(name==="trace"||name==="quiet"||name==="concurrent"){
    if(i) setTimeout(()=>terminalContext.ui.notify("SMOKE_POLL_"+name+"_"+i,"info"),30);
    setTimeout(()=>{publish();finish();},200);
   } else {publish();setTimeout(finish,120);}
   return s;
  }});
}
"""

def run(width, node, provider, root, tmux=False, ux=False):
    work = root / str(width)
    work.mkdir()
    agent = work / "agent"
    agent.mkdir()
    settings = json.loads((ROOT / "settings.json").read_text())
    settings["packages"] = []
    for name in ("extensions", "skills", "prompts", "AGENTS.md"):
        (agent / name).symlink_to(ROOT / name)
    (agent / "settings.json").write_text(json.dumps(settings))
    env = {"PATH": f"{Path(node).parent}:{ROOT / 'bin'}:/opt/homebrew/bin:/usr/bin:/bin",
           "HOME": str(work), "TMPDIR": str(work), "TERM": "xterm-256color",
           "PI_CODING_AGENT_DIR": str(agent), "PI_OFFLINE": "1",
           "SUPERBASH_BIN": str(ROOT / "bin/superbash")}
    if ux:
        recovery = work / "superbash-recovery-123-456.log"
        recovery.write_text("FAIL Map.test.tsx\nTest Files 1 failed | 1 passed (2)\nTests 3 failed | 3 passed (6)\n")
        (work / "react-fixture.sh").write_text(
            "i=0; while [ $i -lt 12 ]; do printf 'React stack frame %s %s\\n' \"$i\" '" + "error-boundary boilerplate " * 5 + "'; i=$((i+1)); done\n"
            "sleep 0.8; printf 'CHANGED_DIAGNOSTIC\\n'; sleep 1; printf 'FINAL_FAILURE_DIAGNOSTIC\\n'; exit 7\n")
        for command in (["git", "init", "-q"], ["git", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
                        "-c", "core.hooksPath=/dev/null", "commit", "-q", "--allow-empty", "-m", "fixture"]):
            subprocess.run(command, cwd=work, env=env, check=True, capture_output=True)
        env["PI_SMOKE_RECOVERY"] = str(recovery)
        env["PI_SMOKE_RECEIPTS"] = str(work / "receipts")
    master, slave = pty.openpty()
    fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", 42, width, 0, 0))
    command = [str(ROOT / "bin/pi"), "--offline", "--no-session", "--tools", "superbash",
               "--model", "smoke/local", "-e", str(provider)]
    socket = str(work / "tmux.sock")
    tmux_command = ["tmux", "-S", socket, "-f", "/dev/null"]
    # tmux uses Unix sockets. IP networking remains denied for the entire tree.
    profile = NO_NETWORK + ("(allow network* (local unix-socket))(allow network* (remote unix-socket))" if tmux else "")
    sandbox = ["/usr/bin/sandbox-exec", "-p", profile]
    if tmux:
        server = subprocess.run([*sandbox, *tmux_command, "new-session", "-d", "-s", "probe",
                                 "-x", str(width), "-y", "42", *command],
                                env=env, cwd=work, capture_output=True)
        if server.returncode:
            raise AssertionError(server.stderr.decode(errors="replace"))
        command = [*tmux_command, "attach-session", "-t", "probe"]
    proc = subprocess.Popen([*sandbox, *command],
                            stdin=slave, stdout=slave, stderr=slave, env=env, cwd=work)
    os.close(slave)
    output = bytearray()
    issues = []
    scenarios = ("quick", "slow", "fail", "background", "finished", "expand") + (("contradiction", "trace", "quiet", "inspect", "concurrent") if ux else ())
    def wait(marker, timeout=12):
        deadline = time.monotonic() + timeout
        while marker not in output and time.monotonic() < deadline:
            if select.select([master], [], [], .1)[0]:
                try:
                    data = os.read(master, 65536)
                except OSError as error:
                    if error.errno != errno.EIO:
                        raise
                    break
                if not data:
                    break
                output.extend(data)
        if marker not in output:
            raise AssertionError(f"Missing {marker!r}: {bytes(output[-2200:])!r}")
    def send_click(x, y):
        os.write(master, ("\x1b[<0;" + str(x + 1) + ";" + str(y + 1) + "M\x1b[<0;" + str(x + 1) + ";" + str(y + 1) + "m").encode())

    def wait_pane(marker):
        deadline = time.monotonic() + 3
        while time.monotonic() < deadline:
            if select.select([master], [], [], .02)[0]:
                output.extend(os.read(master, 65536))
            pane = subprocess.check_output([*tmux_command, "capture-pane", "-p", "-t", "probe"], env=env)
            if marker in pane: return pane
        raise AssertionError("Pane did not show " + repr(marker))

    def click_disclosure(prefix):
        pane = subprocess.check_output([*tmux_command, "capture-pane", "-p", "-t", "probe"], env=env)
        row = next((i for i, line in enumerate(pane.splitlines()) if line.startswith(prefix)), None)
        if row is None: raise AssertionError("No disclosure " + repr(prefix))
        send_click(1, row)

    try:
        wait(b"SMOKE_READY")
        for name in scenarios:
            output.clear()
            os.write(master, name.encode() + b"\r")
            if name == "slow":
                wait(b"SLOW_FIRST")
                if b"SLOW_LAST" in output:
                    raise AssertionError("Slow command did not visibly stream before completion")
            if name in ("trace", "quiet", "concurrent"):
                for poll in range(1, 7 if name in ("trace", "concurrent") else 6):
                    wait(("SMOKE_POLL_" + name + "_" + str(poll)).encode())
                    pane = subprocess.check_output([*tmux_command, "capture-pane", "-p", "-S", "-300", "-t", "probe"], env=env) if tmux else re.sub(rb"\x1b\[[0-?]*[ -/]*[@-~]", b"", bytes(output))
                    (work / (name + "-poll-" + str(poll) + ".txt")).write_bytes(pane)
                    if tmux and name == "trace" and poll >= 2:
                        block = pane if b"Superbash jobs" in pane else re.split(rb"superbash job status", pane)[-1]
                        if not re.search(rb"(?:Running|Failed) \xc2\xb7 \d+\.\ds", block) or b"$ sh react-fixture.sh" not in block:
                            issues.append("Trace poll " + str(poll) + " hides state, elapsed time or command identity")
                        if poll == 3 and b"No new output" not in block and b"Last output" not in block:
                            issues.append("Unchanged poll has no explicit no-new-output cue")
                        if poll == 4 and b"CHANGED_DIAGNOSTIC" not in block:
                            issues.append("Changed poll lost its new diagnostic")
                        if poll in (2, 4) and b"New output" not in block and b"Last output" not in block:
                            issues.append("Changed poll needs a visible new-output cue")
                        if poll >= 5 and (b"FINAL_FAILURE_DIAGNOSTIC" not in block or (b"code 7" not in block and b"Exit 7" not in block)):
                            issues.append("Final failure diagnostic or exit status was hidden")
                    if tmux and name == "concurrent" and poll == 2:
                        widget = pane.split(b"Superbash jobs")[-1]
                        if b"CONCURRENT_A" not in widget or b"CONCURRENT_B" not in widget:
                            issues.append("Concurrent jobs lost distinct command identities")
                        if b"Superbash jobs" in pane:
                            click_disclosure(b"[+] Running")
                            wait_pane(b"Executed command / submitted script")
                            os.write(master, b"DRAFT_PROBE")
                            wait(b"DRAFT_PROBE")
                            os.write(master, b"\x15")
                            click_disclosure(b"[-] Running")
                            wait_pane(b"[+] Running")
                    if tmux and name in ("quiet", "trace", "concurrent") and b"Superbash jobs" in pane and b"superbash job status" in pane:
                        issues.append("Collapsed status calls clutter the transcript")
                    if tmux and name == "quiet" and poll in (2, 3) and b"No output yet" not in pane:
                        issues.append("Quiet poll must say no output yet")
            wait(("SMOKE_PASS_" + name).encode())
            visible = re.sub(rb"\x1b\[[0-?]*[ -/]*[@-~]", b"", bytes(output))
            if tmux:
                visible = subprocess.check_output([*tmux_command, "capture-pane", "-p", "-S", "-300", "-t", "probe"], env=env)
            (work / (name + ".txt")).write_bytes(visible)
            expected = {"quick": [b"QUICK_OK"], "slow": [b"SLOW_FIRST", b"SLOW_LAST"],
                        "fail": [b"FAIL_DIAGNOSTIC", b"Exit 7"],
                        "background": [b"sleep 5"],
                        "finished": [b"sleep 0.3", b"Finished"]}.get(name, [])
            for marker in expected:
                if marker not in visible:
                    raise AssertionError(f"{name}: missing visible {marker!r}: {visible[-3000:]!r}")
            if name == "finished":
                times = re.findall(rb"Finished \xc2\xb7 (\d+\.\d+s)", visible)
                if (len(times) < (1 if b"Superbash jobs" in visible else 2)) or len(set(times)) != 1:
                    raise AssertionError(f"Finished job elapsed time changed: {times!r}: {visible[-4000:]!r}")
            if name == "contradiction":
                if b"Test failures reported in output" not in visible:
                    issues.append("Test failure summaries need an explicit warning alongside shell exit 0")
                if b"Exit 0" not in visible or b"Tests 3 failed" not in visible:
                    issues.append("Contradictory test/shell signals were lost")
            if name == "trace":
                if b"FINAL_FAILURE_DIAGNOSTIC" not in visible or (b"Superbash jobs" not in visible and b"CHANGED_DIAGNOSTIC" not in visible):
                    issues.append("New or final diagnostics were lost")
            if tmux and name in ("finished", "inspect") and b"Superbash jobs" in visible:
                click_disclosure(b"[+] Finished")
                captured = wait_pane(b"Executed command / submitted script")
                (work / "widget-mouse-expanded.txt").write_bytes(captured)
                if name == "inspect":
                    all_pages = captured
                    for _ in range(20):
                        rows = captured.splitlines()
                        found = [(i, re.search(rb"\[<\] (\d+)/(\d+) \[>\]", row)) for i, row in enumerate(rows)]
                        found = [(i, match) for i, match in found if match]
                        if not found: break
                        row, match = found[0]
                        if match[1] == match[2]: break
                        send_click(rows[row].index(b"[>]") + 1, row)
                        captured = wait_pane(str(int(match[1]) + 1).encode() + b"/" + match[2])
                        all_pages += captured
                    compact = re.sub(rb"\s+", b"", all_pages)
                    for token in (b"printf'SCRIPT_ORIGINAL\\n'", b"sleep0.3", b"printf'SCRIPT_DONE\\n'", b"SUBMITTED_19", b"Statefinished"):
                        if token not in compact: issues.append("Expanded script recovery lost " + repr(token))
                    (work / "widget-script-all-pages.txt").write_bytes(all_pages)
                click_disclosure(b"[-] Finished")
                wait_pane(b"[+] Finished")
            if name in ("expand", "contradiction", "trace", "finished", "inspect"):
                output.clear()
                os.write(master, b"\x0f")
                wait(b"Tool output: expanded")
                if name == "expand":
                    wait(b"EXP_01")
                if name == "inspect":
                    wait(b"SCRIPT_ORIGINAL")
                    wait(b"SCRIPT_DONE")
                if tmux:
                    expanded = subprocess.check_output([*tmux_command, "capture-pane", "-p", "-S", "-3000", "-t", "probe"], env=env)
                    (work / (name + "-expanded.txt")).write_bytes(expanded)
                    if name == "contradiction" and str(recovery).encode() not in re.sub(rb"\s+", b"", expanded):
                        issues.append("Expanded command lost the exact recovery path")
                (work / (name + "-expanded.bin")).write_bytes(output)
                output.clear()
                os.write(master, b"\x0f")
                wait(b"Tool output: collapsed")
        os.write(master, b"/quit\r")
        deadline = time.monotonic() + 3
        while proc.poll() is None and time.monotonic() < deadline:
            if select.select([master], [], [], .05)[0]:
                try:
                    os.read(master, 65536)
                except OSError:
                    break
        if proc.wait(timeout=1) != 0:
            raise AssertionError(f"Pi exited {proc.returncode}")
        return {"columns": width, "scenarios": scenarios, "ux_issues": issues}
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait()
        os.close(master)
        if tmux:
            subprocess.run([*tmux_command, "kill-server"], env=env, capture_output=True)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tmux", action="store_true", help="Use a disposable tmux socket and the normal launcher")
    parser.add_argument("--ux", action="store_true", help="Exercise sanitized test-failure and long background-poll fixtures")
    options = parser.parse_args()
    if options.tmux and not shutil.which("tmux"):
        parser.error("tmux must be on PATH")
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Node is required")
    ai = (ROOT / "node_modules/@earendil-works/pi-ai/dist/index.js").resolve(strict=True).as_uri()
    root = Path(tempfile.mkdtemp(prefix="pi-tui-smoke-", dir="/private/tmp"))
    provider = root / "provider.mjs"
    provider.write_text(PROVIDER.replace("__AI__", ai))
    results = [run(width, node, provider, root, options.tmux, options.ux) for width in (60, 120)]
    print(json.dumps({"fixture_dir": str(root), "tmux": options.tmux, "results": results}, indent=2))
    if any(row["ux_issues"] for row in results):
        raise SystemExit(1)

if __name__ == "__main__":
    main()

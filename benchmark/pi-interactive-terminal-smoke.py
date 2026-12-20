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
export default function(pi) {
 const cost={input:0,output:0,cacheRead:0,cacheWrite:0,total:0};
 const cases={
  quick:[{command:"printf 'QUICK_%s\\n' OK"}],
  slow:[{command:"printf 'SLOW_%s\\n' FIRST; sleep 0.6; printf 'SLOW_%s\\n' LAST"}],
  fail:[{command:"printf 'FAIL_%s\\n' DIAGNOSTIC >&2; exit 7"}],
  expand:[{command:"printf 'EXP_%02d\\n' 1 2 3 4 5 6 7 8 9 10 11 12"}],
  background:[{command:"sleep 5",waitMs:0},{action:"status"},{action:"cancel"},{action:"status"}],
  finished:[{command:"sleep 0.3",waitMs:0},{action:"status",waitMs:2000},{action:"status"}]
 };
 pi.on("session_start",(_e,ctx)=>ctx.ui.notify("SMOKE_READY","info"));
 pi.registerProvider("smoke",{api:"smoke",baseUrl:"http://127.0.0.1:1",apiKey:"offline",
  models:[{id:"local",name:"local",input:["text"],cost,contextWindow:32000,maxTokens:100,reasoning:false}],
  streamSimple(m,{messages}){
   const u=messages.findLastIndex(x=>x.role==="user");
   const user=messages[u]; const name=typeof user.content==="string"?user.content:user.content[0].text;
   if(!Object.hasOwn(cases,name)) throw Error("Unexpected scenario "+name);
   const results=messages.slice(u+1).filter(x=>x.role==="toolResult");
   const texts=results.map(x=>x.content.filter(c=>c.type==="text").map(c=>c.text).join("\n"));
   if(name==="fail" && results.length && (!results[0].isError || !texts[0].includes("code 7") || !texts[0].includes("FAIL_DIAGNOSTIC")))
     throw Error("Failure receipt mismatch");
   if(name!=="fail" && results.some((x,i)=>x.isError &&
      !(name==="background" && i>=2 && /: (cancelled|cancelling)/.test(texts[i]))))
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
   const id=texts[0]?.match(/Job ([0-9a-f-]{36}):/)?.[1];
   const args=done?null:{...cases[name][i],...(i && (name==="background"||name==="finished")?{command:id}:{})};
   const content=done?{type:"text",text:"SMOKE_PASS_"+name}:{type:"toolCall",id:name+"-"+i,name:"superbash",arguments:args};
   const reason=done?"stop":"toolUse";
   const message={role:"assistant",content:[content],stopReason:reason,provider:m.provider,model:m.id,api:m.api,
    timestamp:Date.now(),usage:{input:0,output:0,cacheRead:0,cacheWrite:0,totalTokens:0,cost}};
   const s=createAssistantMessageEventStream();s.push({type:"start",partial:{...message,content:[]}});
   if(done){s.push({type:"text_start",contentIndex:0,partial:message});s.push({type:"text_end",contentIndex:0,content:content.text,partial:message});}
   else{s.push({type:"toolcall_start",contentIndex:0,partial:message});s.push({type:"toolcall_end",contentIndex:0,toolCall:content,partial:message});}
   setTimeout(()=>{s.push({type:"done",reason,message});s.end();},120);return s;
  }});
}
"""

def run(width, node, provider, root, tmux=False):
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
    try:
        wait(b"SMOKE_READY")
        for name in ("quick", "slow", "fail", "background", "finished", "expand"):
            output.clear()
            os.write(master, name.encode() + b"\r")
            if name == "slow":
                wait(b"SLOW_FIRST")
                if b"SLOW_LAST" in output:
                    raise AssertionError("Slow command did not visibly stream before completion")
            wait(("SMOKE_PASS_" + name).encode())
            visible = re.sub(rb"\x1b\[[0-?]*[ -/]*[@-~]", b"", bytes(output))
            if tmux:
                visible = subprocess.check_output([*tmux_command, "capture-pane", "-p", "-S", "-300", "-t", "probe"], env=env)
            (work / (name + ".txt")).write_bytes(visible)
            expected = {"quick": [b"QUICK_OK"], "slow": [b"SLOW_FIRST", b"SLOW_LAST"],
                        "fail": [b"FAIL_DIAGNOSTIC", b"Exit 7"],
                        "background": [b"sleep 5", b"No output yet"],
                        "finished": [b"sleep 0.3", b"Finished"]}.get(name, [])
            for marker in expected:
                if marker not in visible:
                    raise AssertionError(f"{name}: missing visible {marker!r}: {visible[-3000:]!r}")
            if name == "finished":
                times = re.findall(rb"Finished \xc2\xb7 (\d+\.\d+s)", visible)
                if len(times) < 2 or len(set(times)) != 1:
                    raise AssertionError(f"Finished job elapsed time changed: {times!r}: {visible[-4000:]!r}")
            if name == "expand":
                output.clear()
                os.write(master, b"\x0f")
                wait(b"EXP_01")
                os.write(master, b"\x0f")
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
        return {"columns": width, "scenarios": ["quick", "slow", "fail", "background", "finished", "expand"]}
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
    print(json.dumps({"fixture_dir": str(root), "tmux": options.tmux, "results":
                      [run(width, node, provider, root, options.tmux) for width in (60, 120)]}, indent=2))

if __name__ == "__main__":
    main()

//! Benchmark only: no browser, transport, permissions, or runtime integration.
use serde_json::{json, Value};
use std::io::{self, Read};
use std::time::Instant;
const LIMIT: usize = 25_000;
const STATES: [&str; 6] = ["disabled", "readonly", "required", "checked", "selected", "expanded"];
fn js_space(c: char) -> bool {
    matches!(c, '\u{0009}'..='\u{000d}' | '\u{0020}' | '\u{00a0}' | '\u{1680}' | '\u{2000}'..='\u{200a}' | '\u{2028}' | '\u{2029}' | '\u{202f}' | '\u{205f}' | '\u{3000}' | '\u{feff}')
}
fn normalize(s: &str) -> String {
    s.split(js_space).filter(|s| !s.is_empty()).collect::<Vec<_>>().join(" ")
}
fn valid_id(s: &str) -> bool {
    s.len() <= 32 && s.split_once('_').is_some_and(|(a,b)| !a.is_empty() && !b.is_empty() && a.bytes().all(|x| x.is_ascii_digit()) && b.bytes().all(|x| x.is_ascii_digit()))
}
fn valid_role(s: &str) -> bool {
    !s.is_empty() && s.len() <= 40 && s.as_bytes()[0].is_ascii_alphabetic() && s.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-')
}
fn row(node: &Value, id: &str, name: &str) -> String {
    let clean: String = name.chars().map(|c| if matches!(c, '\u{0000}'..='\u{001f}' | '\u{007f}'..='\u{009f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}') {' '} else {c}).collect();
    let mut label = String::new();
    for c in normalize(&clean).chars() {
        let escaped = match c { '"' => "\\\"".to_string(), '\\' => "\\\\".to_string(), _ => c.to_string() };
        if label.len() + escaped.len() > 60 { label.push('…'); break; }
        label.push_str(&escaped);
    }
    let role = node["role"].as_str().filter(|r| valid_role(r)).unwrap_or("text");
    let states: Vec<_> = STATES.iter().copied().filter(|s| node[*s].as_bool() == Some(true)).collect();
    let suffix = if states.is_empty() { String::new() } else { format!(" [{}]", states.join(",")) };
    format!("uid={id} {role} \"{label}\"{suffix}")
}
fn too_large() -> Value { json!({"error":"browser-find-tree-too-large","remedy":"inspect the relevant section from the regular snapshot spill"}) }
// The JS oracle receives validated criteria from parseFind. Scope and legacy
// text lookup are deliberately out of scope, not silently approximated.
fn lookup(input: &Value) -> Value {
    let q = &input["criteria"];
    if q.get("scope").is_some() || input["snapshot"].is_string() { return json!({"unsupported":true}); }
    let Some(needle) = q["needle"].as_str() else { return json!({"unsupported":true}); };
    let role = q["role"].as_str();
    let exact = q["exact"].as_bool().unwrap_or(false);
    let mut stack = vec![&input["snapshot"]]; let mut visited = 0; let mut count = 0; let mut matches = Vec::new();
    while let Some(node) = stack.pop() {
        if visited >= LIMIT { return too_large(); } visited += 1;
        if !node.is_object() { continue; }
        if let Some(children) = node["children"].as_array() {
            if children.len() + stack.len() > LIMIT { return too_large(); }
            stack.extend(children.iter().rev());
        }
        let (Some(id), Some(name)) = (node["id"].as_str(), node["name"].as_str()) else { continue; };
        if !valid_id(id) || role.is_some_and(|r| node["role"].as_str().map(str::to_lowercase).as_deref() != Some(r)) { continue; }
        let label = normalize(name).to_lowercase();
        if if exact { label != needle } else { !label.contains(needle) } {continue;}
        count += 1;
        if count <= 8 { matches.push(row(node, id, name)); }
    }
    if count == 0 { return json!({"text":"No matching snapshot elements. Check the visible label or inspect the page before retrying."}); }
    json!({"text":format!("Matching snapshot elements: {} of {count}. Use a fresh uid from this tab.\n{}",matches.len(),matches.join("\n"))})
}
fn main() -> Result<(),Box<dyn std::error::Error>> {
    let mode = std::env::args().nth(1).unwrap_or_default();
    if mode == "--noop" { return Ok(()); }
    let mut input = String::new(); io::stdin().read_to_string(&mut input)?;
    let value: Value = serde_json::from_str(&input)?;
    if mode == "--cases" {
        let cases = value.as_array().ok_or("expected case array")?;
        println!("{}", json!(cases.iter().map(lookup).collect::<Vec<_>>()));
    } else if mode == "--bench" {
        let n: usize = std::env::args().nth(2).ok_or("iterations required")?.parse()?;
        for _ in 0..20 { std::hint::black_box(lookup(&value)); }
        let start = Instant::now();
        for _ in 0..n { std::hint::black_box(lookup(std::hint::black_box(&value))); }
        let lookup_ns = start.elapsed().as_nanos();
        let start = Instant::now();
        for _ in 0..n { let parsed = serde_json::from_str(std::hint::black_box(&input))?; std::hint::black_box(lookup(&parsed)); }
        println!("{}",json!({"lookup_ns":lookup_ns,"parse_lookup_ns":start.elapsed().as_nanos(),"iterations":n}));
    } else { return Err("expected --cases or --bench N".into()); }
    Ok(())
}

use std::process::Command;

#[test]
fn raw_truncation_survives_spill_failure() {
    let exe = env!("CARGO_BIN_EXE_superbash");
    let output = Command::new(exe)
        // A regular file cannot hold a spill; do not change the parent env.
        .env("TMPDIR", exe)
        .args([
            "--command",
            r#"awk 'BEGIN { for (i=1; i<=2500; i++) printf "fixture-line-%05d with harmless text\n", i }'"#,
        ])
        .output()
        .expect("run superbash");
    assert!(output.status.success());
    let envelope: serde_json::Value = serde_json::from_slice(&output.stdout).expect("JSON envelope");

    assert_eq!(envelope["truncated"], true);
    assert_eq!(envelope["structured_truncated"], true);
    assert_eq!(envelope["truncation"]["totalLines"], 2500);
    assert_eq!(envelope["truncation"]["totalBytes"], 95000);
    assert!(envelope["fullOutputPath"].is_null());
    assert!(envelope["text"]
        .as_str()
        .unwrap()
        .ends_with("[Output omitted; full output could not be saved.]"));
}

---
description: Standup — dash-only bullet report from nurmdrafi commits in Barikoi repos, commit message/body only
argument-hint: "[since-date[..until-date]] [repo-path ...]"
---

Standup report from git history.

Scope:
- Repos: paths given as arguments; otherwise every git repo under `~/Barikoi` (its subdirectories) — never assume cwd. Only projects under the Barikoi org — verify `git remote get-url origin` matches barikoi (github.com/barikoi/*); skip everything else.
- Author "nurmdrafi" only — `git log --all --author=nurmdrafi`; never include others' commits.
- Date override: an argument of the form `YYYY-MM-DD` or `YYYY-MM-DD..YYYY-MM-DD` replaces the default window — since = <since-date> 17:00, until = <until-date> 17:00, or today 17:00 when no until-date is given; explicit dates skip the off-day adjustment entirely. Every other argument is a repo path.
- Window (default, no date argument): yesterday 5 pm through today 5 pm, anchored on working days only — work week Sunday–Thursday, Friday and Saturday off. Step back from yesterday while the day is Friday or Saturday, then use that day's 17:00 as the start: today Saturday or Sunday → `--since="last thursday 17:00"`, any other day → `--since="yesterday 17:00"`. End is always `--until="today 17:00"`.

Execution — one pass, read-only:
- Run `node "$HOME/.pi/agent/scripts/workflows/standup.mjs" [WINDOW] [-- REPO ...]`. Omit the optional groups when using defaults. The script collects unique commits per repository from locally available refs only; it does not fetch. Pass supplied repo paths as separate arguments after `--`.
- If the collector reports incomplete or limited output, narrow the scope before writing a report. If a subject is too vague, read only the matching commit body from the same verified repo.
- This step collects evidence, not the final standup. Do not add unsupported commits or changes.

Source of truth: commit subject + body only — no diffs, no files, no code, no branches.
Content: feature level only — state the feature and what was implemented; no file names, paths, component/module names, no technical jargon.

Output — strict:
- Every line starts with "-" with no leading space; no headings, no bold labels, no intro or closing sentence.
- Merge related work aggressively — one bullet per meaningful change, trivial or duplicate commits folded in; aim for 5–10 bullets; use fewer if fewer distinct changes are supported. If the cap forces a merge across repos, name both projects in the brackets.
- Plain action verbs; short sha prefix only when it helps.
- End each bullet with the project display name in square brackets, same for blockers: repo slug with separators as spaces, words capitalized, known acronyms uppercase (UBL, JTI, AKG, CNL, BKOI, MQTT, API, JS); then drop the generic words dashboard, frontend, backend, survey from the display name — e.g. `ubl-survey-dashboard` → `[UBL]`, `jti-dashboard` → `[JTI]`, `polar-backend` → `[Polar]`; if nothing would remain, keep the full name.
- Order: the window's work, then blockers. Omit the blockers section entirely when there are none; never print "- No blockers".
- Print to terminal only; never create, write, or save any file.

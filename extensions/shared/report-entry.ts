import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";

/** One report row. `label` renders dim before the text (pad it to align
 *  columns); `kind` tints the whole text line. */
export interface ReportLine {
  text: string;
  label?: string;
  kind?: "accent" | "dim";
}

export interface ReportSection {
  heading?: string;
  lines: ReportLine[];
}

/** Data shape stored in a report entry (plain JSON, survives reload). */
export interface ReportData {
  title: string;
  subtitle?: string;
  sections: ReportSection[];
}

/** Minimal theme surface used by the formatter. */
export interface ReportTheme {
  bold(text: string): string;
  fg(color: string, text: string): string;
}

/** Format a report the way `/session` prints: bold title, optional dim
 *  subtitle, then blank-line-separated sections with bold headings. */
export function formatReport(data: ReportData, theme: ReportTheme): string {
  const out: string[] = [theme.bold(data.title)];
  if (data.subtitle) out.push(theme.fg("dim", data.subtitle));
  for (const section of data.sections) {
    out.push("");
    if (section.heading) out.push(theme.bold(section.heading));
    for (const line of section.lines) {
      const body = line.kind === "accent"
        ? theme.fg("accent", line.text)
        : line.kind === "dim"
          ? theme.fg("dim", line.text)
          : line.text;
      out.push(line.label ? `${theme.fg("dim", line.label)}${body}` : body);
    }
  }
  return out.join("\n");
}

/** Register the inline transcript renderer for a report entry type.
 *  Entries do not participate in LLM context. */
export function registerReportRenderer(pi: ExtensionAPI, customType: string): void {
  pi.registerEntryRenderer(customType, (entry, _options, theme) => {
    const data = entry.data as ReportData | undefined;
    if (!data) return undefined;
    return new Text(formatReport(data, theme), 1, 0);
  });
}

/** Append a report entry to the session transcript. */
export function appendReport(pi: ExtensionAPI, customType: string, data: ReportData): void {
  pi.appendEntry(customType, data);
}

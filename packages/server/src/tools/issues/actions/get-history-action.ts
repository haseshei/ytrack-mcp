import { MCPError, ErrorType } from "../../../error-handling.js";
import { getRepositoryContainer } from "../../../ports/container.js";
import { IssueActivity } from "../../../youtrack/types.js";

export interface GetHistoryArgs {
  id: string;
  top?: number;
}

interface HistoryResult {
  content: Array<{ type: "text"; text: string }>;
  structuredContent: {
    issueId: string;
    activities: IssueActivity[];
  };
}

export class GetHistoryAction {
  async execute(args: GetHistoryArgs): Promise<HistoryResult> {
    if (!args.id) {
      throw new MCPError("id is required for 'getHistory' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ID" });
    }

    const top = args.top ?? 20;
    const activities = await getRepositoryContainer().issues.getHistory(args.id, top);

    const lines: string[] = [`History for ${args.id} (${activities.length} event${activities.length === 1 ? "" : "s"}):`];

    for (const activity of activities) {
      const date = new Date(activity.timestamp);
      const dateStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")} ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
      const author = activity.author?.login ?? "unknown";

      let description: string;
      const categoryId = activity.category?.id ?? "";

      if (categoryId === "CommentCategory") {
        description = "added comment";
      } else if (categoryId === "IssueCreatedCategory") {
        description = "created issue";
      } else if (categoryId === "IssueResolvedCategory") {
        description = "resolved issue";
      } else if (activity.field?.name) {
        const fieldName = activity.field.name;
        const added = formatValue(activity.added);
        const removed = formatValue(activity.removed);
        if (removed && added) {
          description = `${fieldName}: ${removed} → ${added}`;
        } else if (added) {
          description = `${fieldName} set to ${added}`;
        } else if (removed) {
          description = `${fieldName} cleared (was ${removed})`;
        } else {
          description = `${fieldName} changed`;
        }
      } else {
        description = "changed";
      }

      lines.push(`${dateStr} ${author}: ${description}`);
    }

    return {
      content: [{ type: "text", text: lines.join("\n") }],
      structuredContent: {
        issueId: args.id,
        activities,
      },
    };
  }
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) {
    if (value.length === 0) return "";
    return value.map(formatSingleValue).filter(Boolean).join(", ");
  }
  return formatSingleValue(value);
}

function formatSingleValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    if (typeof obj["name"] === "string") return obj["name"];
    if (typeof obj["text"] === "string") return obj["text"].slice(0, 80);
    if (typeof obj["login"] === "string") return obj["login"];
  }
  return String(value);
}

// YouTrack Commands API — validate and apply commands to issues.

import { getYouTrackClient } from "./client.js";
import { MCPError, ErrorType } from "../error-handling.js";

const client = () => getYouTrackClient();

interface CommandDescription {
  description?: string;
  error?: boolean;
}

interface AssistResponse {
  commands?: CommandDescription[];
  suggestions?: Array<{ option?: string; description?: string; prefix?: string }>;
}

/**
 * Pre-flight validate a command string via POST /api/commands/assist.
 * Throws MCPError if any command entry has error: true.
 */
export async function validateCommand(command: string, issueId: string): Promise<void> {
  const response = await client().request<AssistResponse>("/api/commands/assist", {
    method: "POST",
    body: JSON.stringify({
      query: command,
      issues: [{ idReadable: issueId }],
    }),
  });

  const erroredCommands = (response.commands ?? []).filter((c) => c.error === true);
  if (erroredCommands.length > 0) {
    const descriptions = erroredCommands
      .map((c) => c.description)
      .filter(Boolean)
      .join("; ");

    const suggestions = (response.suggestions ?? [])
      .map((s) => s.option ?? s.prefix ?? s.description)
      .filter(Boolean)
      .slice(0, 5);

    const suggestionText =
      suggestions.length > 0
        ? ` Suggestions: ${suggestions.join(", ")}`
        : "";

    throw new MCPError(
      `Invalid command '${command}': ${descriptions || "command syntax error"}.${suggestionText}`,
      ErrorType.PARAMETER_ERROR,
      {
        code: "INVALID_COMMAND",
        details: { command, issueId, erroredCommands, suggestions },
      }
    );
  }
}

export interface ApplyCommandParams {
  issueId: string;
  command: string;
  silent?: boolean;
  comment?: string;
}

/**
 * Apply a command to a single issue via POST /api/commands.
 */
export async function applyCommand(params: ApplyCommandParams): Promise<void> {
  const { issueId, command, silent, comment } = params;

  const body: Record<string, unknown> = {
    query: command,
    issues: [{ idReadable: issueId }],
  };

  if (silent !== undefined) {
    body.silent = silent;
  }
  if (comment !== undefined && comment !== "") {
    body.comment = comment;
  }

  await client().request(
    "/api/commands?fields=query,issues(idReadable,id),commands(description,error)",
    {
      method: "POST",
      body: JSON.stringify(body),
    }
  );
}

import { getYouTrackClient } from "../../../youtrack/client.js";
import { MCPError, ErrorType } from "../../../error-handling.js";

export interface SprintIssuesArgs {
  boardId?: string;
  boardName?: string;
  sprintId?: string;
  sprintName?: string;
  projectKey?: string;
  top?: number;
  skip?: number;
}

export class SprintIssuesAction {
  async execute(args: SprintIssuesArgs): Promise<unknown> {
    const client = getYouTrackClient();

    const top = Math.min(args.top ?? 50, 100);
    const skip = args.skip ?? 0;

    // --- Validate inputs ---
    const hasBoardIdentifier = !!(args.boardId || args.boardName || args.projectKey);
    if (!hasBoardIdentifier) {
      throw new MCPError(
        "At least one of boardId, boardName, or projectKey is required",
        ErrorType.PARAMETER_ERROR,
        { code: "MISSING_BOARD_IDENTIFIER" }
      );
    }

    const hasSprintIdentifier = !!(args.sprintId || args.sprintName);
    if (!hasSprintIdentifier) {
      throw new MCPError(
        "At least one of sprintId or sprintName is required (use 'current' for the active sprint)",
        ErrorType.PARAMETER_ERROR,
        { code: "MISSING_SPRINT_IDENTIFIER" }
      );
    }

    // --- Resolve board ---
    let boardId: string;
    let boardName: string;

    if (args.boardId) {
      boardId = args.boardId;
      // If we also need the name for YQL (always needed), fetch it
      if (!args.boardName) {
        const board: any = await client.request(
          `/api/agiles/${boardId}?fields=id,name`
        );
        boardName = board.name ?? boardId;
      } else {
        boardName = args.boardName;
      }
    } else {
      // Resolve from boardName or projectKey
      const boards: any[] = await client.request(
        `/api/agiles?fields=id,name,projects(shortName)&$top=50`
      );

      let matched: any | undefined;

      if (args.boardName) {
        const nameLower = args.boardName.toLowerCase();
        matched = (boards ?? []).find(
          (b: any) => (b.name ?? "").toLowerCase() === nameLower
        );
        if (!matched) {
          throw new MCPError(
            `Board not found: '${args.boardName}'`,
            ErrorType.YOUTRACK_API_ERROR,
            {
              code: "BOARD_NOT_FOUND",
              details: { boardName: args.boardName },
              suggestions: [
                "Use manageProjects with action 'listBoards' to see available boards",
              ],
            }
          );
        }
      } else if (args.projectKey) {
        const keyLower = args.projectKey.toLowerCase();
        matched = (boards ?? []).find((b: any) =>
          (b.projects ?? []).some(
            (p: any) => (p.shortName ?? "").toLowerCase() === keyLower
          )
        );
        if (!matched) {
          throw new MCPError(
            `No board found for project '${args.projectKey}'`,
            ErrorType.YOUTRACK_API_ERROR,
            {
              code: "BOARD_NOT_FOUND",
              details: { projectKey: args.projectKey },
              suggestions: [
                "Use manageProjects with action 'listBoards' to see available boards",
              ],
            }
          );
        }
      }

      boardId = matched!.id;
      boardName = matched!.name ?? boardId;
    }

    // --- Resolve sprint name ---
    let resolvedSprintName: string;
    let resolvedSprintId: string | undefined = args.sprintId;

    if (args.sprintName) {
      resolvedSprintName = args.sprintName;
    } else {
      // Resolve from sprintId
      const sprint: any = await client.request(
        `/api/agiles/${boardId}/sprints/${args.sprintId}?fields=id,name`
      );
      resolvedSprintName = sprint.name ?? args.sprintId!;
      resolvedSprintId = sprint.id ?? args.sprintId;
    }

    // --- Build YQL ---
    // Special case: "current" → {current sprint}
    const sprintYqlToken =
      resolvedSprintName.toLowerCase() === "current"
        ? "{current sprint}"
        : `{${resolvedSprintName}}`;

    const yqlQuery = `Board {${boardName}}: ${sprintYqlToken}`;

    // --- Fetch issues ---
    const issueFields =
      "id,idReadable,summary,created,updated,resolved," +
      "customFields(name,value(name,login,fullName,text))";

    const issues: any[] = await client.request(
      `/api/issues?query=${encodeURIComponent(yqlQuery)}&fields=${issueFields}&$top=${top}&$skip=${skip}`
    );

    const mappedIssues = (issues ?? []).map((issue: any) => ({
      id: issue.id ?? "",
      idReadable: issue.idReadable ?? "",
      summary: issue.summary ?? "",
      created: issue.created ?? null,
      updated: issue.updated ?? null,
      resolved: issue.resolved ?? null,
      customFields: (issue.customFields ?? []).map((cf: any) => ({
        name: cf.name ?? "",
        value: cf.value ?? null,
      })),
    }));

    const total = mappedIssues.length;
    const hasMore = total === top;

    const sprintDisplayName =
      resolvedSprintName.toLowerCase() === "current"
        ? "current sprint"
        : resolvedSprintName;

    const text = `Found ${total} issue${total === 1 ? "" : "s"} in sprint '${sprintDisplayName}' on board '${boardName}'`;

    return {
      content: [{ type: "text", text }],
      structuredContent: {
        board: { id: boardId, name: boardName },
        sprint: {
          id: resolvedSprintId,
          name: resolvedSprintName,
        },
        issues: mappedIssues,
        total,
        yqlQuery,
        hasMore,
      },
    };
  }
}

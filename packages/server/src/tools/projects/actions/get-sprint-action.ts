import { getYouTrackClient } from "../../../youtrack/client.js";
import { MCPError, ErrorType } from "../../../error-handling.js";

export interface GetSprintArgs {
  boardId?: string;
  boardName?: string;
  projectKey?: string;
  sprintName?: string;
}

interface SprintInfo {
  id: string;
  name: string;
  goal?: string | null;
  start?: number | null;
  finish?: number | null;
  archived?: boolean;
  isDefault?: boolean;
  unresolvedIssuesCount?: number | null;
}

export class GetSprintAction {
  async execute(args: GetSprintArgs): Promise<unknown> {
    const client = getYouTrackClient();

    // --- Resolve board ---
    let boardId: string;
    let boardName: string;

    if (args.boardId) {
      boardId = args.boardId;
      // Fetch board name for display
      try {
        const board: any = await client.request(
          `/api/agiles/${boardId}?fields=id,name`
        );
        boardName = board.name ?? boardId;
      } catch {
        boardName = boardId;
      }
    } else if (args.boardName || args.projectKey) {
      // Fetch all boards to resolve by name or project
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
    } else {
      throw new MCPError(
        "At least one of boardId, boardName, or projectKey is required",
        ErrorType.PARAMETER_ERROR,
        { code: "MISSING_BOARD_IDENTIFIER" }
      );
    }

    // --- Resolve sprint ---
    const sprintFields =
      "id,name,goal,start,finish,archived,isDefault,unresolvedIssuesCount";

    let sprint: SprintInfo | null = null;
    let noActiveSprint = false;

    if (!args.sprintName) {
      // Fetch current sprint
      try {
        const current: any = await client.request(
          `/api/agiles/${boardId}/sprints/current?fields=${sprintFields}`
        );
        if (current && current.id) {
          sprint = {
            id: current.id,
            name: current.name ?? "",
            goal: current.goal ?? null,
            start: current.start ?? null,
            finish: current.finish ?? null,
            archived: current.archived ?? false,
            isDefault: current.isDefault ?? false,
            unresolvedIssuesCount: current.unresolvedIssuesCount ?? null,
          };
        } else {
          noActiveSprint = true;
        }
      } catch (err: any) {
        // 404 = no active sprint
        const status =
          err?.statusCode ?? err?.status ?? err?.response?.status ?? 0;
        if (status === 404 || String(err?.message ?? "").includes("404")) {
          noActiveSprint = true;
        } else {
          throw err;
        }
      }
    } else {
      // Fetch all sprints and find by name
      const sprints: any[] = await client.request(
        `/api/agiles/${boardId}/sprints?fields=${sprintFields}&$top=100`
      );
      const nameLower = args.sprintName.toLowerCase();
      const found = (sprints ?? []).find(
        (s: any) => (s.name ?? "").toLowerCase() === nameLower
      );
      if (found) {
        sprint = {
          id: found.id,
          name: found.name ?? "",
          goal: found.goal ?? null,
          start: found.start ?? null,
          finish: found.finish ?? null,
          archived: found.archived ?? false,
          isDefault: found.isDefault ?? false,
          unresolvedIssuesCount: found.unresolvedIssuesCount ?? null,
        };
      } else {
        throw new MCPError(
          `Sprint '${args.sprintName}' not found on board '${boardName}'`,
          ErrorType.YOUTRACK_API_ERROR,
          {
            code: "SPRINT_NOT_FOUND",
            details: { sprintName: args.sprintName, boardName },
            suggestions: [
              "Use manageProjects with action 'getSprint' (omit sprintName) to get the current sprint",
            ],
          }
        );
      }
    }

    // --- Build YQL query ---
    let yqlQuery = "";
    if (sprint) {
      yqlQuery = `Board {${boardName}}: {${sprint.name}}`;
    }

    // --- Build human-readable text ---
    let text: string;
    if (noActiveSprint || !sprint) {
      text = `No active sprint on board '${boardName}'`;
    } else {
      const parts: string[] = [`Sprint '${sprint.name}' on board '${boardName}'`];
      if (sprint.goal) parts.push(`goal: ${sprint.goal}`);
      if (sprint.start != null || sprint.finish != null) {
        const startStr = sprint.start
          ? new Date(sprint.start).toISOString().slice(0, 10)
          : "?";
        const endStr = sprint.finish
          ? new Date(sprint.finish).toISOString().slice(0, 10)
          : "?";
        parts.push(`dates: ${startStr} → ${endStr}`);
      }
      if (sprint.unresolvedIssuesCount != null) {
        parts.push(`${sprint.unresolvedIssuesCount} unresolved issues`);
      }
      text = parts.join(", ");
    }

    return {
      content: [{ type: "text", text }],
      structuredContent: {
        board: { id: boardId, name: boardName },
        sprint,
        noActiveSprint: noActiveSprint || !sprint,
        yqlQuery,
      },
    };
  }
}

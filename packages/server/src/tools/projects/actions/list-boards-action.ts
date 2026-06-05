import { getYouTrackClient } from "../../../youtrack/client.js";

export interface ListBoardsArgs {
  projectKey?: string;
}

interface BoardSprint {
  id: string;
  name: string;
  start?: number | null;
  finish?: number | null;
  archived?: boolean;
}

interface BoardProject {
  id: string;
  shortName?: string;
  name?: string;
}

interface Board {
  id: string;
  name: string;
  projects?: BoardProject[];
  currentSprint?: BoardSprint | null;
  sprints?: BoardSprint[];
}

export class ListBoardsAction {
  async execute(args: ListBoardsArgs): Promise<unknown> {
    const client = getYouTrackClient();

    const fields =
      "id,name,projects(id,shortName,name)," +
      "currentSprint(id,name,start,finish,archived)," +
      "sprints(id,name,archived)";

    const raw: any[] = await client.request(
      `/api/agiles?fields=${fields}&$top=50`
    );

    let boards: Board[] = (raw ?? []).map((b: any) => ({
      id: b.id ?? "",
      name: b.name ?? "",
      projects: (b.projects ?? []).map((p: any) => ({
        id: p.id ?? "",
        shortName: p.shortName ?? "",
        name: p.name ?? "",
      })),
      currentSprint: b.currentSprint
        ? {
            id: b.currentSprint.id ?? "",
            name: b.currentSprint.name ?? "",
            start: b.currentSprint.start ?? null,
            finish: b.currentSprint.finish ?? null,
            archived: b.currentSprint.archived ?? false,
          }
        : null,
      sprints: (b.sprints ?? []).map((s: any) => ({
        id: s.id ?? "",
        name: s.name ?? "",
        archived: s.archived ?? false,
      })),
    }));

    const filteredByProject = !!args.projectKey;

    if (args.projectKey) {
      const key = args.projectKey.toLowerCase();
      boards = boards.filter((board) =>
        (board.projects ?? []).some(
          (p) => p.shortName?.toLowerCase() === key
        )
      );
    }

    const total = boards.length;

    let text: string;
    if (total === 0) {
      text = args.projectKey
        ? `Found 0 boards for project ${args.projectKey}`
        : "Found 0 boards";
    } else if (args.projectKey) {
      const names = boards.map((b) => b.name).join(", ");
      text = `Found ${total} board${total === 1 ? "" : "s"} for project ${args.projectKey}: ${names}`;
    } else {
      text = `Found ${total} board${total === 1 ? "" : "s"}`;
    }

    return {
      content: [{ type: "text", text }],
      structuredContent: {
        boards,
        total,
        filteredByProject,
      },
    };
  }
}

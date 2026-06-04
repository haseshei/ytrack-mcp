import { getRepositoryContainer } from "../../../ports/container.js";
import { YouTrackIssue } from "../../../youtrack/types.js";
import { YouTrackQueryBuilder } from "../../../youtrack/query-builder.js";
import { LIMITS } from "../../../config/index.js";
import { paginated } from "../../pagination.js";

export interface SearchIssuesArgs {
  query?: string;
  project?: string;
  assignee?: string;
  state?: string;
  recent?: number;
  unresolved?: boolean;
  overdue?: boolean;
  limit?: number;
}

export class SearchIssuesAction {
  @paginated({
    key: "issues",
    defaultLimit: LIMITS.DEFAULT_ISSUE_LIMIT,
    maxLimit: LIMITS.MAX_ISSUE_LIMIT,
    noteOnMore: `More results exist. Narrow your query or increase 'limit' (max ${LIMITS.MAX_ISSUE_LIMIT}) to retrieve them.`,
  })
  async execute(args: SearchIssuesArgs): Promise<{ issues: YouTrackIssue[] }> {
    const { query, project, assignee, state, recent, unresolved, overdue, limit } = args;
    // limit is already requestedLimit+1 (injected by @paginated)

    let searchQuery: string;
    let searchTop: number = limit!;

    if (query) {
      searchQuery = query;
    } else {
      const builder = new YouTrackQueryBuilder();
      if (project)    builder.inProject(project);
      if (assignee === "me") builder.assignedToMe();
      else if (assignee)     builder.assignedTo(assignee);
      if (state)      builder.withState(state);
      if (recent)     builder.updatedWithin(recent, "days");
      if (unresolved) builder.unresolved();
      if (overdue)    builder.overdue();
      builder.limit(limit!).orderBy("updated");
      const built = builder.build();
      searchQuery = built.query;
      searchTop = built.top ?? limit!;
    }

    const issues = await getRepositoryContainer().issues.search(searchQuery, searchTop);
    return { issues };
  }
}

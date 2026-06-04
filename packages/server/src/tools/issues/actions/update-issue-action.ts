import { getRepositoryContainer } from "../../../ports/container.js";
import { YouTrackIssue, IssueFieldsInput } from "../../../youtrack/types.js";
import { MCPError, ErrorType } from "../../../error-handling.js";

export interface UpdateIssueArgs {
  id: string;
  fields?: Array<{ name: string; value: string }>;
  state?: string;
  assignee?: string;
  comment?: string;
}

export class UpdateIssueAction {
  async execute(args: UpdateIssueArgs): Promise<YouTrackIssue | undefined> {
    const { id, fields, state, assignee, comment } = args;

    if (!id) throw new MCPError("id is required for 'update' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ID" });

    const repos = getRepositoryContainer();
    let issue: YouTrackIssue | undefined;

    if (fields && fields.length > 0) {
      const fieldsObject: Record<string, unknown> = {};
      for (const field of fields) {
        fieldsObject[field.name] = field.value;
      }
      // field.value comes from external JSON input — cast to IssueFieldsInput since we have no
      // further schema at this boundary; transformCustomFields handles unexpected shapes gracefully.
      issue = await repos.issues.update(id, fieldsObject as IssueFieldsInput);
    }

    if (state) {
      issue = await repos.issues.moveToState(id, state);
    }

    if (assignee) {
      issue = assignee === "unassign"
        ? await repos.issues.unassign(id)
        : await repos.issues.assign(id, assignee);
    }

    if (comment) {
      await repos.comments.add(id, comment);
    }

    // If no explicit update was requested, return the current state
    if (!fields?.length && !state && !assignee) {
      issue = await repos.issues.get(id);
    }

    return issue;
  }
}

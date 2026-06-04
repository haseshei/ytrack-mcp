import { getRepositoryContainer } from "../../../ports/container.js";
import { YouTrackIssue, IssueFieldsInput } from "../../../youtrack/types.js";
import {
  validateIssueCreation,
  CreateIssueParams,
} from "../../validation/issue-validation.js";
import { MCPError, ErrorType } from "../../../error-handling.js";

export interface CreateIssueArgs {
  project: string;
  summary: string;
  description?: string;
  type?: string;
  priority?: string;
  assignee?: string;
  state?: string;
  tags?: string[];
}

export class CreateIssueAction {
  async execute(args: CreateIssueArgs): Promise<YouTrackIssue> {
    const { project, summary, description, type, priority, assignee, state, tags } = args;

    if (!project) throw new MCPError("project is required for 'create' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_PROJECT" });
    if (!summary) throw new MCPError("summary is required for 'create' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_SUMMARY" });

    const params: CreateIssueParams = { project, summary, description, type, priority, assignee, state, tags };
    validateIssueCreation(params);

    const fields: IssueFieldsInput = {};
    if (description !== undefined)  fields.description = description;
    if (type)                       fields.Type        = { name: type,     $type: "EnumBundleElement" };
    if (priority)                   fields.Priority    = { name: priority, $type: "EnumBundleElement" };
    if (assignee)                   fields.Assignee    = { login: assignee };
    if (state)                      fields.State       = { name: state,    $type: "StateBundleElement" };
    if (tags && tags.length > 0)    fields.Tags        = tags.map((tag) => ({ name: tag }));

    return getRepositoryContainer().issues.create(project, summary, fields);
  }
}

import { getRepositoryContainer } from "../../../ports/container.js";
import { MCPError, ErrorType } from "../../../error-handling.js";

export interface ListTagsArgs {
  projectKey: string;
}

export class ListTagsAction {
  async execute(args: ListTagsArgs): Promise<unknown> {
    if (!args.projectKey) throw new MCPError("projectKey is required for 'listTags' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_PROJECT_KEY" });
    return getRepositoryContainer().articles.listProjectTags(args.projectKey);
  }
}

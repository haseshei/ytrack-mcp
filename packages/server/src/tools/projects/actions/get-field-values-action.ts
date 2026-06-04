import { getRepositoryContainer } from "../../../ports/container.js";
import { MCPError, ErrorType } from "../../../error-handling.js";

export interface GetFieldValuesArgs {
  projectKey: string;
}

export class GetFieldValuesAction {
  async execute(args: GetFieldValuesArgs): Promise<unknown> {
    if (!args.projectKey) throw new MCPError("projectKey is required for 'getFieldValues' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_PROJECT_KEY" });

    const result = await getRepositoryContainer().projects.getFieldValues(args.projectKey);
    return {
      ...result,
      note: "Use these field names and values when constructing searchIssues queries or bulk commands. Multi-word values must be wrapped in {curly braces} in YouTrack Query Language, e.g. state: {In Progress}",
    };
  }
}

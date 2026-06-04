import { getRepositoryContainer } from "../../../ports/container.js";
import { MCPError, ErrorType } from "../../../error-handling.js";

export interface GetProjectArgs {
  projectKey: string;
  includeStates?: boolean;
  includeMembers?: boolean;
  includeVersions?: boolean;
  includeStats?: boolean;
  includeAgileConfig?: boolean;
}

export class GetProjectAction {
  async execute(args: GetProjectArgs): Promise<Record<string, unknown>> {
    const { projectKey, includeStates, includeMembers, includeVersions, includeStats, includeAgileConfig } = args;

    if (!projectKey) throw new MCPError("projectKey is required for 'get' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_PROJECT_KEY" });

    const projects = getRepositoryContainer().projects;
    const project = await projects.get(projectKey);
    const result: Record<string, unknown> = { ...project };

    if (includeStates)      result.states            = await projects.getStates(projectKey);
    if (includeMembers)     result.members           = await projects.getMembers(projectKey);
    if (includeVersions)    result.versions          = await projects.getVersions(projectKey);
    if (includeStats)       result.stats             = await projects.getStats(projectKey);
    if (includeAgileConfig) result.agileCapabilities = await projects.assessCapabilities(projectKey);

    return result;
  }
}

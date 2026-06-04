import { getRepositoryContainer } from "../../../ports/container.js";
import { MCPError, ErrorType } from "../../../error-handling.js";

export interface AssessCapabilitiesArgs {
  projectKey: string;
}

export class AssessCapabilitiesAction {
  async execute(args: AssessCapabilitiesArgs): Promise<unknown> {
    if (!args.projectKey) throw new MCPError("projectKey is required for 'assessCapabilities' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_PROJECT_KEY" });
    return getRepositoryContainer().projects.assessCapabilities(args.projectKey);
  }
}

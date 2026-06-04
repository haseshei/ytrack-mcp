import { getRepositoryContainer } from "../../../ports/container.js";
import { ProjectCreationOptions } from "../../../youtrack/projects.js";
import { MCPError, ErrorType } from "../../../error-handling.js";

export interface CreateProjectArgs {
  name?: string;
  key?: string;
  lead?: string;
  description?: string;
  template?: "scrum" | "kanban" | "basic";
  workflow?: string;
  visibility?: "private" | "public";
  createAgileBoard?: boolean;
}

export class CreateProjectAction {
  async execute(args: CreateProjectArgs): Promise<unknown> {
    const { name, key, lead, description, template, workflow, visibility, createAgileBoard = true } = args;

    if (!name || !key || !lead) {
      throw new MCPError("name, key, and lead are required for 'create' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_REQUIRED_FIELDS" });
    }

    const options: ProjectCreationOptions = { name, key, description, template, workflow, visibility, lead, createAgileBoard };
    return getRepositoryContainer().projects.create(options);
  }
}

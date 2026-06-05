import { getRepositoryContainer } from "../../../ports/container.js";
import { validateCommand } from "../../../youtrack/commands.js";
import { MCPError, ErrorType } from "../../../error-handling.js";

export interface ApplyCommandArgs {
  id: string;
  command: string;
  silent?: boolean;
  comment?: string;
  skipValidation?: boolean;
}

export class ApplyCommandAction {
  async execute(args: ApplyCommandArgs): Promise<{
    issueId: string;
    command: string;
    silent: boolean | undefined;
    comment: string | undefined;
    validationPassed: boolean;
    applied: true;
    message: string;
  }> {
    if (!args.id) {
      throw new MCPError(
        "id is required for 'command' action",
        ErrorType.PARAMETER_ERROR,
        { code: "MISSING_ID" }
      );
    }
    if (!args.command) {
      throw new MCPError(
        "command is required for 'command' action",
        ErrorType.PARAMETER_ERROR,
        { code: "MISSING_COMMAND" }
      );
    }

    const skipValidation = args.skipValidation ?? false;

    if (!skipValidation) {
      // validateCommand throws MCPError with code INVALID_COMMAND if the command is invalid
      await validateCommand(args.command, args.id);
    }

    const applyParams: { issueId: string; command: string; silent?: boolean; comment?: string } = {
      issueId: args.id,
      command: args.command,
    };
    if (args.silent !== undefined) applyParams.silent = args.silent;
    if (args.comment !== undefined) applyParams.comment = args.comment;

    await getRepositoryContainer().issues.applyCommand(applyParams);

    const commentNote =
      args.comment ? ` (with comment: "${args.comment}")` : "";
    const message = `Applied command '${args.command}' to ${args.id}${commentNote}`;

    return {
      issueId: args.id,
      command: args.command,
      silent: args.silent,
      comment: args.comment,
      validationPassed: !skipValidation,
      applied: true,
      message,
    };
  }
}

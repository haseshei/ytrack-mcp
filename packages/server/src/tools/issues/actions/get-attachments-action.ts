import { MCPError, ErrorType } from "../../../error-handling.js";
import { getRepositoryContainer } from "../../../ports/container.js";

export interface GetAttachmentsArgs {
  id?: string;
  issueId?: string;
  mimeType?: string;
  attachmentType?: string;
}

export class GetAttachmentsAction {
  async execute(args: GetAttachmentsArgs): Promise<unknown[]> {
    const targetId = args.issueId ?? args.id;
    if (!targetId) {
      throw new MCPError("issueId is required for 'getAttachments' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ISSUE_ID" });
    }

    let attachments = await getRepositoryContainer().issues.getAttachments(targetId);

    const { mimeType, attachmentType = "all" } = args;
    if (mimeType) {
      attachments = attachments.filter((att: any) => att.mimeType?.startsWith(mimeType));
    } else if (attachmentType === "images") {
      attachments = attachments.filter((att: any) => att.mimeType?.startsWith("image/"));
    } else if (attachmentType === "documents") {
      attachments = attachments.filter(
        (att: any) => att.mimeType?.startsWith("application/") || att.mimeType?.startsWith("text/")
      );
    }

    return attachments;
  }
}

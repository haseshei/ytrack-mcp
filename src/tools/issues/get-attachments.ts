// Get issue attachments tool

import { registerTool } from "../registry.js";
// TODO: migrate to port layer — currently calls YouTrack directly (see src/ports/)

registerTool(
  "getAttachments",
  "Get attachments for a YouTrack issue with optional filtering by type or MIME type. Use this to retrieve files, images, or documents attached to an issue. Returns attachment metadata including URLs, file names, and sizes.",
  "issues",
  {
    issueId: {
      type: "string",
      description: "Issue ID (e.g., 'TH-123').",
      required: true
    },
    mimeType: {
      type: "string",
      description: "Filter by MIME type prefix (e.g., 'image/' for all images, 'application/pdf' for PDFs, 'text/' for text files)",
      required: false
    },
    type: {
      type: "string",
      description: "Filter by attachment category: 'images' (image/* types), 'documents' (application/* and text/* types), or 'all' (no filtering)",
      default: "all",
      required: false
    }
  },
  async ({ issueId, mimeType, type = "all" }) => {
    const { getAttachments } = await import("../../youtrack/attachments.js");
    let attachments = await getAttachments(issueId);

    // Apply filters
    if (mimeType) {
      attachments = attachments.filter(att => att.mimeType?.startsWith(mimeType));
    } else if (type === "images") {
      attachments = attachments.filter(att => att.mimeType?.startsWith('image/'));
    } else if (type === "documents") {
      attachments = attachments.filter(att => 
        att.mimeType?.startsWith('application/') || 
        att.mimeType?.startsWith('text/')
      );
    }

    return attachments;
  },
  {
    title: "Get Issue Attachments",
    annotations: { readOnlyHint: true }
  }
);

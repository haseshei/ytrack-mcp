// Attachment management operations

import { getYouTrackClient } from "./client.js";
import { Attachment } from "./types.js";

const client = () => getYouTrackClient();

export async function getAttachments(id: string): Promise<Attachment[]> {
  const fields = client().getStandardFields('attachment');
  return client().request(
    `/api/issues/${encodeURIComponent(id)}/attachments?fields=${fields}`
  );
}

export async function deleteAttachment(issueId: string, attachmentId: string): Promise<void> {
  await client().request(
    `/api/issues/${encodeURIComponent(issueId)}/attachments/${attachmentId}`, 
    { method: "DELETE" }
  );
}

// Note: File upload would require multipart/form-data handling
// which is more complex and would need additional implementation
export async function uploadAttachment(_issueId: string, _fileName: string, _fileData: Buffer): Promise<Attachment> {
  // This would need proper multipart form handling
  throw new Error("File upload not implemented - requires multipart/form-data support");
}

// Utility functions
export async function getAttachmentsByType(issueId: string, mimeType: string): Promise<Attachment[]> {
  const attachments = await getAttachments(issueId);
  return attachments.filter(att => att.mimeType.includes(mimeType));
}

export async function getImageAttachments(issueId: string): Promise<Attachment[]> {
  return getAttachmentsByType(issueId, 'image/');
}

export async function getDocumentAttachments(issueId: string): Promise<Attachment[]> {
  const attachments = await getAttachments(issueId);
  const docTypes = ['application/pdf', 'application/msword', 'text/'];
  return attachments.filter(att => 
    docTypes.some(type => att.mimeType.includes(type))
  );
}
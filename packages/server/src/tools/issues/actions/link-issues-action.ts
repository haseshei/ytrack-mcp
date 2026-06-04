import { MCPError, ErrorType } from "../../../error-handling.js";
import { createLogger, LogLevel } from "../../../logging/logger.js";
import { getRepositoryContainer } from "../../../ports/container.js";
import { LinkDirection } from "../../../ports/issue-repository.js";

export interface LinkSpec {
  from: string;
  to: string;
  type: string;
  direction?: "outward" | "inward";
}

export interface LinkIssuesArgs {
  links: LinkSpec[];
}

const logger = createLogger("LinkIssuesAction", LogLevel.INFO);

export class LinkIssuesAction {
  async execute(args: LinkIssuesArgs): Promise<{
    links: Array<{ from: string; to: string; type: string; status: string; error?: string }>;
    summary: { totalLinks: number; successfulLinks: number; failedLinks: number };
    configurationIssues: { missingLinkTypes: string[]; invalidIssueIds: string[] };
  }> {
    const { links } = args;

    if (!links || links.length === 0) {
      throw new MCPError("links array is required and cannot be empty for 'link' action", ErrorType.PARAMETER_ERROR, {
        code: "EMPTY_LINKS_ARRAY",
        suggestions: ["Provide at least one link specification: { from, to, type }"],
      });
    }

    logger.info("Starting link creation", { linkCount: links.length });

    const issueRepo = getRepositoryContainer().issues;
    const allIssueIds = new Set<string>();
    links.forEach((link) => { allIssueIds.add(link.from); allIssueIds.add(link.to); });

    const validation = await issueRepo.validateIds(Array.from(allIssueIds));
    if (validation.invalid.length > 0) {
      throw new MCPError(
        `Cannot create links: ${validation.invalid.length} issue ID(s) do not exist: ${validation.invalid.join(", ")}`,
        ErrorType.PARAMETER_ERROR,
        {
          code: "INVALID_ISSUE_IDS",
          details: { invalidIssueIds: validation.invalid, validIssueIds: validation.valid },
          suggestions: [
            "Verify that all issue IDs exist in YouTrack",
            "Use the 'search' action to find valid issue IDs",
          ],
        }
      );
    }

    const results = await Promise.allSettled(
      links.map(async (link) => {
        const direction: LinkDirection = link.direction ?? "outward";
        await issueRepo.createLink(link.from, link.to, link.type, direction);
        return { from: link.from, to: link.to, type: link.type, direction };
      })
    );

    const linkResults: Array<{ from: string; to: string; type: string; status: string; error?: string }> = [];
    const missingLinkTypes = new Set<string>();

    results.forEach((result, index) => {
      const link = links[index]!;
      if (result.status === "fulfilled") {
        linkResults.push({ from: link.from, to: link.to, type: link.type, status: "created" });
      } else {
        const errorMessage = result.reason instanceof Error ? result.reason.message : String(result.reason);
        linkResults.push({ from: link.from, to: link.to, type: link.type, status: "failed", error: errorMessage });
        if (
          errorMessage.toLowerCase().includes("link type") ||
          errorMessage.toLowerCase().includes("not found") ||
          errorMessage.toLowerCase().includes("unavailable")
        ) {
          missingLinkTypes.add(link.type);
        }
      }
    });

    const successfulLinks = linkResults.filter((l) => l.status === "created").length;
    const failedLinks = linkResults.filter((l) => l.status === "failed").length;

    return {
      links: linkResults,
      summary: { totalLinks: links.length, successfulLinks, failedLinks },
      configurationIssues: { missingLinkTypes: Array.from(missingLinkTypes), invalidIssueIds: [] },
    };
  }
}

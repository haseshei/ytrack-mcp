import { getYouTrackClient } from "../../../youtrack/client.js";

export interface SavedSearchesArgs {
  top?: number;
}

export interface SavedSearch {
  id: string;
  name: string;
  query: string;
  owner?: { login: string; fullName: string } | null;
}

export class SavedSearchesAction {
  async execute(args: SavedSearchesArgs): Promise<unknown> {
    const top = args.top ?? 50;
    const fields = "id,name,query,owner(login,fullName),visibleToGroups(name),updateableBy(name)";
    const raw: any[] = await getYouTrackClient().request(
      `/api/savedQueries?fields=${fields}&$top=${top}`
    );

    const savedSearches: SavedSearch[] = (raw ?? []).map((item: any) => ({
      id: item.id ?? "",
      name: item.name ?? "",
      query: item.query ?? "",
      owner: item.owner ? { login: item.owner.login ?? "", fullName: item.owner.fullName ?? "" } : null,
    }));

    const summaryParts = savedSearches.map((s) => {
      const truncated = s.query.length > 80 ? s.query.slice(0, 77) + "..." : s.query;
      return `'${s.name}' (query: ${truncated})`;
    });

    const message =
      savedSearches.length === 0
        ? "Found 0 saved searches"
        : `Found ${savedSearches.length} saved search${savedSearches.length === 1 ? "" : "es"}: ${summaryParts.join(", ")}`;

    return { message, savedSearches };
  }
}

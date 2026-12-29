import { queryOptions } from "@tanstack/react-query";
import { dataSource } from "./data-source";
import type { DiscoveryResponse } from "./discovery";

export function discoveryQuery(id: string | undefined, genres: string[], revision?: string, after?: string) {
  return queryOptions({
    queryKey: ["shared-discovery", id ?? "", genres.join("|"), revision ?? "", after ?? ""],
    queryFn: (): Promise<DiscoveryResponse> => id ? dataSource.readDiscovery(id, genres, revision, after)
      : Promise.resolve({ status: "processing", pct: 0, snapshot: null }),
    staleTime: 30000,
    refetchInterval: (query) => id && query.state.data?.status === "processing" ? 1500 : false,
    refetchOnWindowFocus: false,
  });
}
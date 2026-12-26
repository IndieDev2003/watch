"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import type { SearchResult } from "@shared/types";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getStreamPathResults } from "@/utils/mediaUtils";

export function SearchComponent({
  streamPath,
  onSelectResult,
}: {
  streamPath: string;
  onSelectResult: (result: SearchResult) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);

  if (!streamPath) return null;

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    try {
      setResults(await getStreamPathResults(streamPath, query.trim()));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-2">
      <form onSubmit={handleSearch} className="flex gap-2">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search streams..."
        />
        <Button type="submit" size="icon" variant="secondary" disabled={loading}>
          <Search className="h-4 w-4" />
        </Button>
      </form>
      {results.length > 0 && (
        <div className="grid max-h-48 gap-1.5 overflow-y-auto">
          {results.map((r, i) => (
            <Card
              key={`${r.url}-${i}`}
              className="flex cursor-pointer items-center justify-between gap-2 p-2 text-xs hover:bg-accent"
              onClick={() => onSelectResult(r)}
            >
              <span className="truncate font-medium">{r.name}</span>
              <span className="shrink-0 text-muted-foreground">
                {r.size ? `${r.size}` : ""}{" "}
                {r.seeders ? `(${r.seeders}S)` : ""}
              </span>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

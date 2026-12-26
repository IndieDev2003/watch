"use client";

import { useEffect, useState } from "react";
import { Megaphone, X } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

interface GitHubIssue {
  id: number;
  title: string;
  body?: string;
  html_url: string;
  updated_at: string;
}

export function AnnounceBanner() {
  const [issue, setIssue] = useState<GitHubIssue | null>(null);

  useEffect(() => {
    const label = process.env.NODE_ENV === "development" ? "test" : "release";
    fetch(
      `https://api.github.com/repos/howardchung/watchparty-announcements/issues?labels=${label}&per_page=1`
    )
      .then((res) => (res.ok ? res.json() : []))
      .then((items: GitHubIssue[]) => {
        const latest = items[0];
        if (!latest) return;
        const ageMs = Date.now() - new Date(latest.updated_at).getTime();
        if (ageMs > 7 * 86400 * 1000) return;
        const dismissed = localStorage.getItem("announcement-dismiss");
        if (dismissed === String(latest.id)) return;
        setIssue(latest);
      })
      .catch(() => {});
  }, []);

  if (!issue) return null;

  return (
    <Alert className="mx-auto my-2 max-w-5xl">
      <Megaphone className="h-4 w-4" />
      <div className="flex items-start justify-between gap-4">
        <div>
          <AlertTitle>{issue.title}</AlertTitle>
          {issue.body && (
            <AlertDescription className="line-clamp-2">
              {issue.body}{" "}
              <a
                href={issue.html_url}
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                Read more
              </a>
            </AlertDescription>
          )}
        </div>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => {
            localStorage.setItem("announcement-dismiss", String(issue.id));
            setIssue(null);
          }}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
    </Alert>
  );
}

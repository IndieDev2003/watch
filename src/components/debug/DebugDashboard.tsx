"use client";

import { useEffect, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { StatsResponse, TimeSeriesEntry } from "@shared/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { formatSize } from "@/utils/mediaUtils";

export function DebugDashboard() {
  const [key, setKey] = useState("");
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [series, setSeries] = useState<TimeSeriesEntry[]>([]);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    const load = async () => {
      const qs = key ? `?key=${encodeURIComponent(key)}` : "";
      const [sRes, tRes] = await Promise.all([
        fetch(`/api/stats${qs}`),
        fetch(`/api/time-series${qs}`),
      ]);
      if (sRes.ok) setStats((await sRes.json()) as StatsResponse);
      if (tRes.ok) setSeries((await tRes.json()) as TimeSeriesEntry[]);
    };
    void load();
    const timer = setInterval(() => void load(), 10_000);
    return () => clearInterval(timer);
  }, [key]);

  const filteredRooms = (stats?.rooms ?? []).filter((r) =>
    r.roomId.toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">WatchParty Observability</h1>
        <Input
          className="w-64"
          placeholder="STATS_KEY (optional)"
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
      </div>

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview & Charts</TabsTrigger>
          <TabsTrigger value="counts">Counts</TabsTrigger>
          <TabsTrigger value="rooms">Active Rooms</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4 pt-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-muted-foreground">
                  Total Rooms
                </CardTitle>
              </CardHeader>
              <CardContent className="text-2xl font-bold">
                {stats?.totalRooms ?? "—"}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-muted-foreground">
                  Permanent Rooms
                </CardTitle>
              </CardHeader>
              <CardContent className="text-2xl font-bold">
                {stats?.permanentRooms ?? "—"}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-muted-foreground">
                  Active Subscribers
                </CardTitle>
              </CardHeader>
              <CardContent className="text-2xl font-bold">
                {stats?.activeSubscribers ?? "—"}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-muted-foreground">
                  Active Users (24h)
                </CardTitle>
              </CardHeader>
              <CardContent className="text-2xl font-bold">
                {stats?.activeUsers24h ?? "—"}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Rooms Over Time</CardTitle>
            </CardHeader>
            <CardContent className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={series}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis
                    dataKey="timestamp"
                    tickFormatter={(v: string) =>
                      new Date(v).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    }
                    fontSize={11}
                  />
                  <YAxis fontSize={11} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="totalRooms"
                    stroke="currentColor"
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
            {stats?.dbSizeBytes !== undefined && (
              <span>MongoDB data size: {formatSize(stats.dbSizeBytes)}</span>
            )}
            {stats?.redisMemoryBytes !== undefined && (
              <span>Redis memory: {formatSize(stats.redisMemoryBytes)}</span>
            )}
          </div>
        </TabsContent>

        <TabsContent value="counts" className="pt-4">
          <Card>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Metric (Today UTC)</TableHead>
                  <TableHead className="text-right">Value</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {Object.entries(stats?.counts ?? {}).map(([k, v]) => (
                  <TableRow key={k}>
                    <TableCell className="font-mono text-xs">{k}</TableCell>
                    <TableCell className="text-right font-medium">{v}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        <TabsContent value="rooms" className="space-y-3 pt-4">
          <Input
            className="max-w-xs"
            placeholder="Filter roomId..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <Card>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Room</TableHead>
                  <TableHead>Video</TableHead>
                  <TableHead>Tier</TableHead>
                  <TableHead>Last Active</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRooms.map((r) => (
                  <TableRow key={r.roomId}>
                    <TableCell className="font-mono text-xs">
                      {r.roomId}
                    </TableCell>
                    <TableCell className="max-w-xs truncate text-xs text-muted-foreground">
                      {r.video || "—"}
                    </TableCell>
                    <TableCell>
                      {r.isSubRoom ? (
                        <Badge>Plus</Badge>
                      ) : (
                        <Badge variant="secondary">Free</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(r.lastUpdateTime).toLocaleString()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

import { TopBar } from "@/components/layout/TopBar";
import { Footer } from "@/components/layout/Footer";

export default function FaqPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <TopBar />
      <main className="mx-auto max-w-3xl flex-1 space-y-4 px-4 py-12">
        <h1 className="text-3xl font-bold">FAQ</h1>
        <div className="space-y-2 text-sm text-muted-foreground">
          <p>
            <strong className="text-foreground">What media formats work?</strong>{" "}
            YouTube, direct HTTP videos, HLS (.m3u8), DASH (.mpd), WebTorrent
            magnet links, screen sharing, and local file sharing (with optional
            browser WebCodecs conversion).
          </p>
          <p>
            <strong className="text-foreground">How do rooms stay in sync?</strong>{" "}
            Every room runs on a dedicated Cloudflare Durable Object using
            hibernatable WebSockets for multi-hour watch sessions.
          </p>
        </div>
      </main>
      <Footer />
    </div>
  );
}

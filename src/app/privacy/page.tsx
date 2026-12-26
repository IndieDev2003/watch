import { TopBar } from "@/components/layout/TopBar";
import { Footer } from "@/components/layout/Footer";

export default function PrivacyPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <TopBar />
      <main className="mx-auto max-w-3xl flex-1 space-y-4 px-4 py-12">
        <h1 className="text-3xl font-bold">Privacy Policy</h1>
        <p className="text-sm text-muted-foreground">
          WatchParty stores only the account, room, and subscription metadata
          needed to operate the service. Peer-to-peer streams travel directly
          between participants over WebRTC.
        </p>
      </main>
      <Footer />
    </div>
  );
}

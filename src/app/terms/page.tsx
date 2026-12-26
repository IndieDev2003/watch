import { TopBar } from "@/components/layout/TopBar";
import { Footer } from "@/components/layout/Footer";

export default function TermsPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <TopBar />
      <main className="mx-auto max-w-3xl flex-1 space-y-4 px-4 py-12">
        <h1 className="text-3xl font-bold">Terms of Service</h1>
        <p className="text-sm text-muted-foreground">
          WatchParty is provided as-is for synchronized viewing with friends.
          Users are responsible for the content they share or stream.
        </p>
      </main>
      <Footer />
    </div>
  );
}

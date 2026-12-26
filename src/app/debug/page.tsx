import { TopBar } from "@/components/layout/TopBar";
import { Footer } from "@/components/layout/Footer";
import { DebugDashboard } from "@/components/debug/DebugDashboard";

export default function DebugPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <TopBar />
      <main className="flex-1">
        <DebugDashboard />
      </main>
      <Footer />
    </div>
  );
}

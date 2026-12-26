import type { Metadata } from "next";
import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { MetadataProvider } from "@/components/providers/MetadataProvider";
import "@/app/globals.css";

export const metadata: Metadata = {
  title: "WatchParty",
  description:
    "Watch together with friends. Chat and react in real time to the same stream, whether it's YouTube, your own video, or a screen share.",
  openGraph: {
    images: ["/screenshot4.png"],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen bg-background text-foreground antialiased">
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem={false}
          disableTransitionOnChange
        >
          <TooltipProvider delayDuration={200}>
            <MetadataProvider>
              {children}
              <Toaster richColors position="top-right" />
            </MetadataProvider>
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

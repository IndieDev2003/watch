import Link from "next/link";

export function Footer() {
  return (
    <footer className="border-t py-6 text-center text-sm text-muted-foreground">
      <div className="mx-auto flex max-w-5xl items-center justify-center gap-6 px-4">
        <Link href="/terms" className="hover:text-foreground transition-colors">
          Terms
        </Link>
        <Link href="/privacy" className="hover:text-foreground transition-colors">
          Privacy
        </Link>
        <Link href="/faq" className="hover:text-foreground transition-colors">
          FAQ
        </Link>
      </div>
    </footer>
  );
}

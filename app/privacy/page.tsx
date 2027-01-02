import type { Metadata } from "next";
import Link from "next/link";
import { PrivacyDetails } from "@/components/PrivacyDetails";

export const metadata: Metadata = { title: "Privacy | Sermon Intelligence" };

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-zinc-950 px-6 py-16 text-white">
      <div className="mx-auto max-w-2xl">
        <Link href="/" className="underline underline-offset-4">Back to Sermon Intelligence</Link>
        <h1 className="mb-6 mt-8 text-3xl font-bold">Privacy</h1>
        <PrivacyDetails />
      </div>
    </main>
  );
}

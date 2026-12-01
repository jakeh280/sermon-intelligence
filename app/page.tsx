import { Faq } from "@/components/Faq";
import { SermonApp } from "@/components/SermonApp";
import { SiteFooter } from "@/components/SiteFooter";

export default function Home() {
  return (
    <main className="flex min-h-full flex-col bg-zinc-950 text-zinc-100 font-sans selection:bg-[#0B6ED0]/30 selection:text-white">
      {/* Background Glow */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
        <div className="absolute -top-[15%] -left-[10%] w-[50%] h-[50%] bg-[#0B6ED0]/10 rounded-full blur-[120px]" />
        <div className="absolute top-[20%] -right-[10%] w-[40%] h-[40%] bg-indigo-600/5 rounded-full blur-[100px]" />
      </div>

      <SermonApp />
      <Faq />
      <SiteFooter />
    </main>
  );
}

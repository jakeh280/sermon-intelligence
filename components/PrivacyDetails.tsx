export function PrivacyDetails() {
  return (
    <ul className="space-y-3 text-xs text-zinc-400 leading-relaxed">
      <li>
        <span className="font-semibold text-zinc-300">Cloud processing</span> sends your transcript to a billing enabled Google Gemini API project. Google states that prompts and responses from paid services are not used to improve its products, though they may be logged for a limited period for policy enforcement and legal requirements. Only submit material you are allowed to share. Read the{" "}
        <a
          href="https://ai.google.dev/gemini-api/terms"
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#3B93E8] underline underline-offset-2"
        >
          Gemini API terms
        </a>
        .
      </li>
      <li>
        <span className="font-semibold text-zinc-300">History on this device.</span> Sermon Intelligence keeps up to 10 generated results in this browser. You can delete them from History. If you use a shared device, clear your history when you’re done.
      </li>
      <li>
        <span className="font-semibold text-zinc-300">Usage limits</span> count each analysis request against per-visitor and sitewide limits to prevent abuse. The limiter on Cloudflare receives only a keyed hash of your IP address, never the address itself, your transcript or the results.
      </li>
      <li>
        <span className="font-semibold text-zinc-300">Aggregate analytics</span> uses Vercel Web Analytics and Cloudflare Web Analytics to understand page traffic and performance. These analytics tools do not use session recordings, and the app does not send transcript text or generated content to either analytics tool. See{" "}
        <a
          href="https://vercel.com/docs/analytics/privacy-policy"
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#3B93E8] underline underline-offset-2"
        >
          Vercel&apos;s privacy information
        </a>{" "}
        and{" "}
        <a
          href="https://developers.cloudflare.com/web-analytics/about/"
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#3B93E8] underline underline-offset-2"
        >
          Cloudflare&apos;s analytics information
        </a>
        .
      </li>
    </ul>
  );
}

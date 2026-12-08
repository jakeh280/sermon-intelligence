import { memo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

// Keep the parser in its own chunk and reuse rendered Markdown when only the
// surrounding UI changes. The component map also drops images from output.
const Markdown = memo(function Markdown({ children, components }: { children: string; components: Components }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
      {children}
    </ReactMarkdown>
  );
});

export default Markdown;

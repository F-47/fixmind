import ReactMarkdown from "react-markdown";

export function InlineCodeText({ children }: { children: string }) {
  return (
    <span>
      <ReactMarkdown
        allowedElements={["code"]}
        unwrapDisallowed
        components={{
          code: ({ children: content }) => (
            <code className="rounded bg-page px-1.5 py-0.5 font-mono text-[0.9em]">{content}</code>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </span>
  );
}

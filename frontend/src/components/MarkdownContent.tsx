import ReactMarkdown from "react-markdown";
import type { Components } from "react-markdown";
import remarkGfm from "remark-gfm";

import { cn } from "@/lib/utils";

interface MarkdownContentProps {
  content: string;
  className?: string;
  compact?: boolean;
  inline?: boolean;
  inverted?: boolean;
}

/**
 * Theme-aware GitHub Flavored Markdown renderer for all EduCore AI outputs
 * (Personal RAG Copilot, Scoped Doubt-Solver, Quizzes, Trajectory Reports,
 * Question Papers, OCR Previews, and Homework Feedback).
 */
export function MarkdownContent({
  content,
  className,
  compact = false,
  inline = false,
  inverted = false,
}: MarkdownContentProps) {
  const components: Components = {
    h1: ({ children }) => (
      <h1
        className={cn(
          "font-semibold tracking-tight",
          compact ? "mt-2 mb-1 text-sm" : "mt-3 mb-1.5 text-base",
          inverted ? "text-primary-foreground" : "text-foreground",
        )}
      >
        {children}
      </h1>
    ),
    h2: ({ children }) => (
      <h2
        className={cn(
          "font-semibold tracking-tight",
          compact ? "mt-2 mb-1 text-[13px]" : "mt-2.5 mb-1 text-sm",
          inverted ? "text-primary-foreground" : "text-foreground",
        )}
      >
        {children}
      </h2>
    ),
    h3: ({ children }) => (
      <h3
        className={cn(
          "font-semibold",
          compact ? "mt-1.5 mb-0.5 text-xs" : "mt-2 mb-1 text-sm",
          inverted ? "text-primary-foreground" : "text-primary",
        )}
      >
        {children}
      </h3>
    ),
    h4: ({ children }) => (
      <h4
        className={cn(
          "font-semibold",
          compact ? "mt-1.5 mb-0.5 text-[11px]" : "mt-2 mb-0.5 text-xs",
          inverted ? "text-primary-foreground/95" : "text-foreground",
        )}
      >
        {children}
      </h4>
    ),
    p: ({ children }) =>
      inline ? (
        <span>{children}</span>
      ) : (
        <p className={cn(compact ? "mb-1.5 last:mb-0" : "mb-2 last:mb-0")}>{children}</p>
      ),
    strong: ({ children }) => (
      <strong className={cn("font-semibold", inverted ? "text-primary-foreground" : "text-foreground")}>
        {children}
      </strong>
    ),
    em: ({ children }) => <em className="italic">{children}</em>,
    ul: ({ children }) => (
      <ul className={cn("list-disc pl-4", compact ? "my-1 space-y-0.5" : "my-1.5 space-y-1")}>{children}</ul>
    ),
    ol: ({ children }) => (
      <ol className={cn("list-decimal pl-4", compact ? "my-1 space-y-0.5" : "my-1.5 space-y-1")}>{children}</ol>
    ),
    li: ({ children }) => <li className="leading-relaxed">{children}</li>,
    blockquote: ({ children }) => (
      <blockquote
        className={cn(
          "my-2 rounded-r-md border-l-2 px-3 py-1.5 text-xs",
          inverted
            ? "border-primary-foreground/50 bg-primary-foreground/10 text-primary-foreground/95"
            : "border-primary/60 bg-primary/5 text-foreground/90",
        )}
      >
        {children}
      </blockquote>
    ),
    hr: () => <hr className={cn("my-2.5", inverted ? "border-primary-foreground/25" : "border-border")} />,
    a: ({ href, children }) => (
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className={cn(
          "underline underline-offset-2",
          inverted ? "text-primary-foreground" : "text-primary hover:opacity-80",
        )}
      >
        {children}
      </a>
    ),
    code: ({ className: codeClassName, children }) => {
      const isBlock = Boolean(codeClassName?.includes("language-")) || String(children).includes("\n");
      if (isBlock) {
        return (
          <pre
            className={cn(
              "touch-scroll my-2 overflow-x-auto rounded-lg border p-2.5 font-mono text-[11px] leading-relaxed",
              inverted
                ? "border-primary-foreground/25 bg-black/25 text-primary-foreground"
                : "border-border bg-muted/70 text-foreground",
            )}
          >
            <code>{children}</code>
          </pre>
        );
      }
      return (
        <code
          className={cn(
            "rounded px-1 py-0.5 font-mono text-[0.9em]",
            inverted ? "bg-primary-foreground/15 text-primary-foreground" : "bg-muted text-foreground",
          )}
        >
          {children}
        </code>
      );
    },
    table: ({ children }) => (
      <div className="touch-scroll my-2 overflow-x-auto rounded-lg border border-border">
        <table className="w-full border-collapse text-left text-xs">{children}</table>
      </div>
    ),
    thead: ({ children }) => (
      <thead className={cn(inverted ? "bg-primary-foreground/15" : "bg-muted/70")}>{children}</thead>
    ),
    tr: ({ children }) => <tr className="border-b border-border/60 last:border-b-0">{children}</tr>,
    th: ({ children }) => <th className="border-b px-2.5 py-1.5 font-semibold">{children}</th>,
    td: ({ children }) => <td className="px-2.5 py-1.5 align-top">{children}</td>,
  };

  const Wrapper = inline ? "span" : "div";

  return (
    <Wrapper
      className={cn(
        "min-w-0 break-words leading-relaxed",
        inline ? "inline" : compact ? "text-xs" : "text-sm",
        className,
      )}
    >
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {content}
      </ReactMarkdown>
    </Wrapper>
  );
}

import React, { useEffect, useRef, useState } from "react";
import { Bot, ChevronDown, Lock, MessageSquare, RotateCcw, Send, Sparkles, X } from "lucide-react";

import { MarkdownContent } from "@/components/MarkdownContent";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { PersonalRagChatResponse, PersonalRagSource } from "@/types/educore";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  sources?: PersonalRagSource[];
  mode?: string;
}

export function PersonalRagChatbot() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [expandedSourcesIdx, setExpandedSourcesIdx] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!user) return;
    setMessages([
      {
        role: "assistant",
        content: `Hi ${user.full_name}! I'm your EduCore Personal RAG Assistant. I have secure access to all your ${user.role} records—ask me anything about your schedule, marks, fees, payroll, or notes.`,
      },
    ]);
    setExpandedSourcesIdx(null);

    apiRequest<{ suggested_prompts: string[] }>("/ai/assistant/suggestions")
      .then((res) => setSuggestions(res.suggested_prompts ?? []))
      .catch(() => setSuggestions([]));
  }, [user?.user_id, user?.role, user?.full_name]);

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open]);

  if (!user) return null;

  const sendPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || sending) return;

    const historyPayload = messages
      .filter((_, idx) => idx > 0)
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, { role: "user", content: trimmed }]);
    setInput("");
    setSending(true);

    try {
      const res = await apiRequest<PersonalRagChatResponse>("/ai/assistant/chat", {
        method: "POST",
        body: JSON.stringify({
          message: trimmed,
          history: historyPayload,
        }),
      });
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: res.answer,
          sources: res.sources,
          mode: res.status,
        },
      ]);
      if (res.suggested_prompts?.length) {
        setSuggestions(res.suggested_prompts);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: err instanceof Error ? err.message : "Failed to query Personal RAG Assistant.",
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendPrompt(input);
  };

  const handleReset = () => {
    setMessages([
      {
        role: "assistant",
        content: `Conversation cleared. Ask me anything about your ${user.role} records, ${user.full_name}!`,
      },
    ]);
    setExpandedSourcesIdx(null);
  };

  return (
    <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-3 z-50 flex flex-col items-start md:bottom-5 md:left-5">
      {open && (
        <div className="mb-2.5 flex h-[min(70dvh,520px)] w-[calc(100vw-1.5rem)] max-w-[400px] flex-col overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-2xl">
          {/* Header */}
          <div className="flex items-center justify-between border-b bg-primary px-4 py-3 text-primary-foreground">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-foreground/15">
                <Bot className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <p className="text-sm font-semibold leading-none">EduCore AI Copilot</p>
                  <Badge className="border-primary-foreground/30 bg-primary-foreground/15 px-1.5 py-0 text-[10px] capitalize text-primary-foreground">
                    {user.role}
                  </Badge>
                </div>
                <p className="mt-1 flex items-center gap-1 text-[11px] opacity-85">
                  <Lock className="h-3 w-3" />
                  Personal RAG • {user.full_name}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleReset}
                title="Clear conversation"
                className="flex h-9 w-9 items-center justify-center rounded-md opacity-80 transition hover:bg-primary-foreground/15 hover:opacity-100"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Minimize"
                className="flex h-9 w-9 items-center justify-center rounded-md opacity-80 transition hover:bg-primary-foreground/15 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="touch-scroll flex-1 space-y-3 overflow-y-auto bg-background p-3.5">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={cn("flex flex-col", msg.role === "user" ? "items-end" : "items-start")}
              >
                <div
                  className={cn(
                    "max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-sm md:text-xs",
                    msg.role === "user"
                      ? "rounded-br-sm bg-primary text-primary-foreground"
                      : "rounded-bl-sm border bg-card text-card-foreground",
                  )}
                >
                  {msg.role === "assistant" ? (
                    <MarkdownContent content={msg.content} compact />
                  ) : (
                    <p className="whitespace-pre-line">{msg.content}</p>
                  )}

                  {msg.role === "assistant" && msg.sources && msg.sources.length > 0 && (
                    <div className="mt-2 border-t pt-1.5">
                      <button
                        type="button"
                        onClick={() => setExpandedSourcesIdx(expandedSourcesIdx === idx ? null : idx)}
                        className="inline-flex min-h-[28px] items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                      >
                        <Sparkles className="h-3 w-3" />
                        {msg.sources.length} RAG context sources
                        <ChevronDown
                          className={cn(
                            "h-3 w-3 transition-transform",
                            expandedSourcesIdx === idx && "rotate-180",
                          )}
                        />
                      </button>

                      {expandedSourcesIdx === idx && (
                        <div className="mt-1.5 space-y-1.5">
                          {msg.sources.map((src, sIdx) => (
                            <div key={sIdx} className="rounded border bg-muted/60 p-2 text-[10px] text-muted-foreground">
                              <div className="flex items-center justify-between font-semibold text-foreground">
                                <span>
                                  [{src.category}] {src.title}
                                </span>
                                <span className="font-mono text-primary">
                                  sim {src.similarity.toFixed(2)}
                                </span>
                              </div>
                              <div className="mt-0.5 line-clamp-3">
                                <MarkdownContent content={src.excerpt} compact className="text-[10px] text-muted-foreground" />
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {sending && (
              <div className="flex items-start">
                <div className="rounded-2xl rounded-bl-sm border bg-card px-3.5 py-2 text-xs text-muted-foreground shadow-sm">
                  Retrieving your RAG records &amp; thinking...
                </div>
              </div>
            )}
          </div>

          {/* Role-Specific Starter Chips */}
          {suggestions.length > 0 && (
            <div className="no-scrollbar touch-scroll flex gap-1.5 overflow-x-auto border-t bg-card px-3 py-2">
              {suggestions.map((s, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={sending}
                  onClick={() => void sendPrompt(s)}
                  className="min-h-[32px] shrink-0 rounded-full border bg-muted/60 px-3 py-1 text-[11px] font-medium text-foreground transition hover:bg-muted active:scale-95"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          {/* Input Bar */}
          <form onSubmit={handleSubmit} className="flex items-center gap-2 border-t bg-card p-3">
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Ask about your ${user.role} info...`}
              className="text-base md:h-9 md:text-xs"
              disabled={sending}
            />
            <Button
              type="submit"
              size="icon"
              className="h-10 w-10 shrink-0 md:h-9 md:w-9"
              disabled={sending || !input.trim()}
            >
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </div>
      )}

      {/* Floating Left-Corner Launcher Pill */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="group flex min-h-[42px] items-center gap-2 rounded-full border border-primary/20 bg-primary px-3.5 py-2 text-primary-foreground shadow-lg transition-all hover:scale-[1.02] hover:shadow-xl active:scale-95 md:gap-2.5 md:px-4 md:py-2.5"
      >
        <span className="relative flex h-2.5 w-2.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-300 opacity-75" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
        </span>
        <MessageSquare className="h-4 w-4" />
        <span className="text-xs font-semibold">AI Copilot</span>
        <span className="rounded-full bg-primary-foreground/20 px-2 py-0.5 text-[10px] capitalize">
          {user.role}
        </span>
      </button>
    </div>
  );
}

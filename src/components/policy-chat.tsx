"use client";

import Link from "next/link";
import { useState } from "react";
import type { ChatHistoryItem } from "@/contracts/chat";
import { authClient } from "@/lib/auth-client";

function specialistLabel(name: string): string {
  if (name === "COMPARISON") return "Comparison";
  if (name === "ADVISOR") return "Advisor";
  if (name === "GLOSSARY") return "Glossary";
  if (name === "CLAIMS") return "Claims";
  if (name === "SUPPORT") return "Support";
  if (name === "EDIT_QUESTIONNAIRE") return "Questionnaire";
  if (name === "CLARIFY") return "Clarify";
  if (name === "UNSUPPORTED") return "Not supported";
  return "Assistant";
}

export function PolicyChat({
  matchId,
  existingVariantId,
  hasSession,
  hasWinner = true,
  canCompare = false,
  initialConversationId = null,
  initialMessages = [],
}: {
  matchId?: string;
  existingVariantId?: string;
  hasSession: boolean;
  hasWinner?: boolean;
  canCompare?: boolean;
  initialConversationId?: string | null;
  initialMessages?: ChatHistoryItem[];
}) {
  const [conversationId, setConversationId] = useState<string | null>(
    initialConversationId,
  );
  const [messages, setMessages] = useState<ChatHistoryItem[]>(initialMessages);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionReady, setSessionReady] = useState(hasSession);

  async function ensureConversation(): Promise<string | null> {
    if (conversationId) return conversationId;

    if (!sessionReady) {
      const anonymous = await authClient.signIn.anonymous();
      if (anonymous.error) {
        setError("Could not send question. Please try again.");
        return null;
      }
      setSessionReady(true);
    }

    const response = await fetch("/api/v1/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(matchId ? { matchId } : { existingVariantId }),
    });

    const data = await response.json();
    if (!response.ok) {
      setError(data.message ?? "Could not start chat.");
      return null;
    }

    setConversationId(data.conversation.id);
    return data.conversation.id;
  }

  async function sendQuestion(rawQuestion: string) {
    const question = rawQuestion.trim();
    if (question.length < 2 || loading) return;

    setLoading(true);
    setError(null);

    const activeId = await ensureConversation();
    if (!activeId) {
      setLoading(false);
      return;
    }

    const clientMessageId = crypto.randomUUID();
    const response = await fetch(`/api/v1/conversations/${activeId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clientMessageId,
        text: question,
        retrievalMode: "rrf",
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      setError(data.message ?? "Could not answer that right now.");
      setLoading(false);
      return;
    }

    setMessages((prev) => [
      ...prev,
      {
        id: clientMessageId,
        role: "USER",
        text: question,
        specialists: [],
        action: null,
        citations: [],
      },
      {
        id: `assistant:${clientMessageId}`,
        role: "ASSISTANT",
        text: data.text,
        specialists: Array.isArray(data.specialists)
          ? data.specialists
          : data.specialist
            ? [data.specialist]
            : [],
        action: data.action ?? null,
        citations: data.citations ?? [],
      },
    ]);
    setInput("");
    setLoading(false);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await sendQuestion(input);
  }

  const quickPrompts = matchId
    ? [
        ...(canCompare ? ["Compare these plans"] : []),
        ...(hasWinner ? ["Why did #1 rank first?"] : []),
        "What is a deductible?",
      ]
    : ["What is a waiting period?", "What is a deductible?"];

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      {messages.length > 0 && (
        <div className="flex flex-col gap-3">
          {messages.map((message) => (
            <div
              key={message.id}
              className={`flex flex-col gap-1.5 ${
                message.role === "USER" ? "items-end" : "items-start"
              }`}
            >
              <div
                className={`max-w-2xl rounded-xl border-2 border-foreground px-4 py-3 text-sm leading-6 shadow-[3px_3px_0px_#141414] ${
                  message.role === "USER" ? "bg-accent-yellow" : "bg-surface"
                }`}
              >
                {message.role === "ASSISTANT" &&
                  message.specialists.length > 0 && (
                    <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-muted">
                      {message.specialists.map(specialistLabel).join(" · ")}
                    </div>
                  )}
                <p className="whitespace-pre-line">{message.text}</p>

                {message.action === "EDIT_QUESTIONNAIRE" && matchId && (
                  <Link
                    href={`/questionnaire?fromMatchId=${encodeURIComponent(matchId)}`}
                    className="mt-2 inline-block text-xs font-bold underline"
                  >
                    Edit answers →
                  </Link>
                )}

                {message.citations.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2 border-t border-foreground/15 pt-2">
                    {message.citations.map((citation) => (
                      <Link
                        key={citation.id}
                        href={`/evidence/${citation.documentId}?page=${citation.pdfPage}`}
                        className="rounded-full border border-foreground bg-accent-sky px-2.5 py-0.5 text-[11px] font-bold hover:underline"
                      >
                        Source p.{citation.pdfPage}
                        {citation.section ? `, §${citation.section}` : ""}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {error && (
        <p className="rounded-lg border-2 border-foreground bg-accent-coral px-3 py-2 text-xs font-semibold">
          {error}
        </p>
      )}

      {messages.length === 0 && quickPrompts.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {quickPrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={loading}
              onClick={() => sendQuestion(prompt)}
              className="rounded-full border-2 border-foreground bg-surface px-3.5 py-1.5 text-xs font-bold shadow-[2px_2px_0px_#141414] transition-transform hover:-translate-y-0.5 disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
        </div>
      )}

      <div className="sticky bottom-4 z-10 rounded-xl border-2 border-foreground bg-surface p-2 shadow-[4px_4px_0px_#141414]">
        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <label htmlFor="policy-chat-input" className="sr-only">
            Ask a question
          </label>
          <input
            id="policy-chat-input"
            type="text"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={
              matchId && !hasWinner
                ? "Ask a general insurance question (e.g. what is a deductible?)..."
                : "Ask a question about these policies — compare, claims, terms, or why one ranked #1..."
            }
            className="flex-1 bg-transparent px-3 py-2 text-sm outline-none placeholder:text-muted"
          />
          <button
            type="submit"
            disabled={loading || input.trim().length < 2}
            className="brutal-button bg-accent-yellow px-5 py-2 text-sm disabled:opacity-50"
          >
            {loading ? "..." : "Ask"}
          </button>
        </form>
      </div>
    </div>
  );
}

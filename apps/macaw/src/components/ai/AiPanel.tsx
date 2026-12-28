"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@/hooks/use-mutation";
import { Sparkles, X, Send, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useProject } from "@/contexts/ProjectContext";
import { aiChat } from "@/data/services/ai.api";
import type { AiIntent, AiChatMessage as ChatMessage } from "@calamo/shared";

const UI_HISTORY_LIMIT = 50;
const CONTEXT_WINDOW = 10;

interface IntentOption {
  id: AiIntent;
  label: string;
}

const ACTION_INTENTS: IntentOption[] = [
  { id: "ask", label: "Ask" },
  { id: "add_input", label: "Add input" },
  { id: "add_step", label: "Add step" },
  { id: "update_step", label: "Edit step" },
];

const MODELING_INTENTS: IntentOption[] = [
  { id: "ask", label: "Ask" },
  { id: "add_field", label: "Add field" },
  { id: "edit_field", label: "Edit field" },
  { id: "delete_field", label: "Delete field" },
  { id: "create_object", label: "New object" },
];

const LISTING_INTENTS: IntentOption[] = [
  { id: "ask", label: "Ask" },
  { id: "create_object", label: "New object" },
];

interface AiPanelProps {
  onClose: () => void;
  onMutated?: () => void;
  pageContext?:
    | { type: "object"; objectId: string }
    | { type: "action"; actionId: string };
}

function storageKey(
  projectId: string,
  pageContext?: AiPanelProps["pageContext"],
) {
  if (pageContext?.type === "object")
    return `calamo-ai-chat-${projectId}-object-${pageContext.objectId}`;
  if (pageContext?.type === "action")
    return `calamo-ai-chat-${projectId}-action-${pageContext.actionId}`;
  return `calamo-ai-chat-${projectId}`;
}

function intentStorageKey(pageContext?: AiPanelProps["pageContext"]) {
  if (pageContext?.type === "object") return "calamo-ai-intent-object";
  if (pageContext?.type === "action") return "calamo-ai-intent-action";
  return "calamo-ai-intent-listing";
}

function loadIntent(
  intents: IntentOption[],
  pageContext?: AiPanelProps["pageContext"],
): AiIntent {
  try {
    const stored = localStorage.getItem(intentStorageKey(pageContext));
    if (stored && intents.some((opt) => opt.id === stored))
      return stored as AiIntent;
  } catch {
    // ignore
  }
  return intents[0]!.id;
}

function loadMessages(
  projectId: string,
  pageContext?: AiPanelProps["pageContext"],
): ChatMessage[] {
  try {
    const stored = sessionStorage.getItem(storageKey(projectId, pageContext));
    return stored ? (JSON.parse(stored) as ChatMessage[]) : [];
  } catch {
    return [];
  }
}

function saveMessages(
  projectId: string,
  messages: ChatMessage[],
  pageContext?: AiPanelProps["pageContext"],
) {
  try {
    sessionStorage.setItem(
      storageKey(projectId, pageContext),
      JSON.stringify(messages),
    );
  } catch {
    // ignore
  }
}

export function AiPanel({ onClose, onMutated, pageContext }: AiPanelProps) {
  const { currentProject } = useProject();
  const router = useRouter();
  const projectId = currentProject?.id ?? "";

  const intents =
    pageContext?.type === "action"
      ? ACTION_INTENTS
      : pageContext?.type === "object"
        ? MODELING_INTENTS
        : LISTING_INTENTS;
  const [intent, setIntent] = useState<AiIntent>(() =>
    loadIntent(intents, pageContext),
  );

  function saveIntent(value: AiIntent) {
    setIntent(value);
    try {
      localStorage.setItem(intentStorageKey(pageContext), value);
    } catch {
      // ignore
    }
  }

  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    projectId ? loadMessages(projectId, pageContext) : [],
  );
  const [input, setInput] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  const { mutate: sendMessage, isLoading } = useMutation(
    async (text: string) => {
      const userMessage: ChatMessage = { role: "user", content: text };
      const next = [...messages, userMessage];
      setMessages(next);
      setInput("");

      const contextMessages = next.slice(-CONTEXT_WINDOW);
      const result = await aiChat(
        projectId,
        contextMessages,
        intent,
        pageContext,
      );

      const assistantContent =
        result.data?.message ??
        result.errors?.join(", ") ??
        "Something went wrong.";
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: assistantContent },
      ]);
      if (result.data?.mutated) {
        router.refresh();
        onMutated?.();
      }
    },
  );

  useEffect(() => {
    if (projectId)
      saveMessages(projectId, messages.slice(-UI_HISTORY_LIMIT), pageContext);
  }, [messages, projectId, pageContext]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  function handleSubmit(e: { preventDefault(): void }) {
    e.preventDefault();
    const text = input.trim();
    if (!text || isLoading || !projectId) return;
    void sendMessage(text);
  }

  function handleClear() {
    setMessages([]);
    if (projectId) saveMessages(projectId, [], pageContext);
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col border-l border-border bg-background sm:relative sm:inset-auto sm:z-auto sm:w-80 sm:shrink-0">
      {/* Header */}
      <div className="flex items-center gap-2 border-b border-border px-4 py-3">
        <Sparkles className="h-4 w-4 text-primary" />
        <span className="text-sm font-medium">AI Assistant</span>
        <div className="ml-auto flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={handleClear}
            title="Clear chat"
            className="text-muted-foreground hover:text-foreground"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.length === 0 && (
          <p className="text-center text-sm text-muted-foreground">
            Select an intent and describe what you want.
          </p>
        )}
        {messages.map((msg, idx) => (
          <div
            key={idx}
            className={cn(
              "max-w-[90%] rounded-lg px-3 py-2 text-sm",
              msg.role === "user"
                ? "ml-auto bg-primary text-primary-foreground"
                : "bg-muted",
            )}
          >
            <p className="whitespace-pre-wrap">{msg.content}</p>
          </div>
        ))}
        {isLoading && (
          <div className="flex max-w-[90%] items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span className="text-muted-foreground">Thinking...</span>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Intent selector + Input */}
      <form
        onSubmit={handleSubmit}
        className="border-t border-border p-3 space-y-2"
      >
        <div className="flex flex-wrap gap-1">
          {intents.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => saveIntent(option.id)}
              className={cn(
                "rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors",
                intent === option.id
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:text-foreground",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              intent === "ask"
                ? "Ask anything..."
                : `Describe what to ${intent.replace("_", " ")}...`
            }
            disabled={isLoading}
            className="h-9 flex-1 text-sm"
          />
          <Button
            type="submit"
            size="icon"
            disabled={isLoading || !input.trim()}
            className="h-9 w-9"
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </form>
    </div>
  );
}

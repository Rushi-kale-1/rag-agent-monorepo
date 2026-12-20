"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ArrowLeft,
  ArrowUp,
  Bot,
  FileText,
  Menu,
  MessageCircle,
  Pencil,
  Plus,
  RotateCw,
  Trash2,
  X,
  LogOut,
} from "lucide-react";
import Brand from "@/components/Brand";

const base = "/api/protected/chat/conversations";

function MessageText({ content }) {
  return (
    <div className="break-words text-[15px] leading-7 [&_p]:whitespace-pre-wrap [&_p:not(:first-child)]:mt-3 [&_h1]:mt-4 [&_h1]:text-xl [&_h1]:font-bold [&_h2]:mt-4 [&_h2]:text-lg [&_h2]:font-bold [&_h3]:mt-3 [&_h3]:font-semibold [&_h4]:mt-3 [&_h4]:font-semibold [&_h5]:mt-3 [&_h5]:font-semibold [&_h6]:mt-3 [&_h6]:font-semibold [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:my-1 [&_li_p]:mt-0 [&_a]:break-all [&_a]:text-[#66537e] [&_a]:underline [&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:border-[#A99FC5] [&_blockquote]:pl-4 [&_blockquote]:text-[#6B6A64] [&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-[#28252E] [&_pre]:p-4 [&_pre]:text-sm [&_pre]:leading-6 [&_pre]:text-white [&_code]:rounded [&_code]:bg-[#E8E4DA] [&_code]:px-1 [&_code]:text-sm [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_hr]:my-4 [&_hr]:border-[#D8D5CC] [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-[#D8D5CC] [&_th]:bg-[#F3F0E8] [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_td]:border [&_td]:border-[#D8D5CC] [&_td]:px-3 [&_td]:py-2">
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={{ table: ({ children }) => <div className="overflow-x-auto"><table>{children}</table></div> }}
      >
        {content}
      </Markdown>
    </div>
  );
}

function ThinkingIndicator() {
  return (
    <p role="status" aria-label="Agent is thinking" className="flex items-center gap-1 text-[15px] leading-7 text-[#77736A]">
      <span>Thinking</span>
      <span aria-hidden="true" className="inline-flex items-center gap-1 pl-0.5">
        {[0, 1, 2].map((dot) => <span key={dot} className="h-1 w-1 rounded-full bg-[#716584] motion-safe:animate-bounce" style={{ animationDelay: `${dot * 150}ms` }} />)}
      </span>
    </p>
  );
}

function ChatSkeleton() {
  return (
    <div role="status" aria-label="Loading conversation" className="space-y-8 motion-safe:animate-pulse">
      <div className="flex justify-end"><div className="h-12 w-36 rounded-2xl bg-[#E8E4DA]" /></div>
      <div className="flex items-start gap-3">
        <div className="h-9 w-9 shrink-0 rounded-xl bg-[#E9E3F0]" />
        <div className="w-full max-w-md space-y-3 pt-1"><div className="h-3 w-20 rounded bg-[#E8E4DA]" /><div className="h-3 w-full rounded bg-[#E8E4DA]" /><div className="h-3 w-3/4 rounded bg-[#E8E4DA]" /></div>
      </div>
      <div className="flex justify-end"><div className="h-12 w-48 rounded-2xl bg-[#E8E4DA]" /></div>
      <div className="flex items-start gap-3">
        <div className="h-9 w-9 shrink-0 rounded-xl bg-[#E9E3F0]" />
        <div className="w-full max-w-sm space-y-3 pt-1"><div className="h-3 w-20 rounded bg-[#E8E4DA]" /><div className="h-3 w-full rounded bg-[#E8E4DA]" /><div className="h-3 w-2/3 rounded bg-[#E8E4DA]" /></div>
      </div>
      <span className="sr-only">Loading conversation…</span>
    </div>
  );
}

async function api(url, body, method) {
  const response = await fetch(
    url,
    method === "DELETE"
      ? { method: "DELETE" }
      : body === undefined
      ? { cache: "no-store" }
      : {
          method: method || "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  if (response.status === 401) {
    window.location.assign("/login?next=/chat");
    throw new Error("Session expired");
  }
  const data = await response.json();
  if (!response.ok)
    throw new Error(
      typeof data.detail === "string"
        ? data.detail
        : data.message || "Request failed. Try again.",
    );
  return data;
}

export default function ChatWorkspace() {
  const [agents, setAgents] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [selected, setSelected] = useState("");
  const [agentId, setAgentId] = useState("");
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [connected, setConnected] = useState(false);
  const [sidebar, setSidebar] = useState(false);
  const [clock, setClock] = useState(() => Date.now());
  const [pending, setPending] = useState(null);
  const [deleting, setDeleting] = useState("");
  const [renaming, setRenaming] = useState("");
  const [pageCursors, setPageCursors] = useState([]);
  const [hasOlder, setHasOlder] = useState(false);
  const [oldestId, setOldestId] = useState(null);
  const [pageLoading, setPageLoading] = useState(false);
  const before = pageCursors.at(-1);
  const viewingOlder = pageCursors.length > 0;
  const loadingMessages = loading || pageLoading || (Boolean(selected) && !connected && !messages.length && !viewingOlder);
  const end = useRef(null);
  const agent = agents.find((item) => item._id === agentId);
  const last = messages.at(-1);
  const unfinished = last?.role === "assistant" && last.status !== "completed";
  const expired =
    unfinished &&
    last.status === "streaming" &&
    clock - new Date(last.updatedAt).getTime() > 300000;
  const refresh = useCallback(
    async () => setConversations(await api(base)),
    [],
  );

  useEffect(() => {
    Promise.allSettled([api("/api/protected/agents"), api(base)]).then(
      ([available, history]) => {
        if (available.status === "fulfilled") {
          setAgents(available.value.agents);
          setAgentId(
            available.value.agents.find((item) => item.modelConfigId)?._id ||
              available.value.agents[0]?._id ||
              "",
          );
        } else setError(available.reason.message);
        if (history.status === "fulfilled") {
          setConversations(history.value);
          const saved = sessionStorage.getItem("selectedChatId");
          const conversation = history.value.find((item) => item.id === saved && !item.deleting);
          if (conversation) {
            setSelected(conversation.id);
            setAgentId(conversation.agentId);
          } else if (saved) sessionStorage.removeItem("selectedChatId");
        } else setError(history.reason.message);
        setLoading(false);
      },
    );
    const timer = setInterval(() => setClock(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!selected) return;
    let disposed = false;
    let stream;
    let timer;
    if (before) {
      api(`${base}/${selected}/messages?before=${encodeURIComponent(before)}`)
        .then((page) => {
          if (disposed) return;
          setMessages(page.messages);
          setHasOlder(page.hasOlder);
          setOldestId(page.oldestId);
          setPageLoading(false);
        })
        .catch((failure) => {
          if (!disposed) {
            setError(failure.message);
            setPageLoading(false);
          }
        });
      return () => { disposed = true; };
    }
    function connect() {
      if (disposed) return;
      stream = new EventSource(`${base}/${selected}/events`);
      stream.onmessage = (event) => {
        if (disposed) return;
        const page = JSON.parse(event.data);
        if (typeof page.title === "string") {
          setConversations((items) => items.map((item) => item.id === selected ? { ...item, title: page.title } : item));
        }
        if (Array.isArray(page.messages)) {
          setMessages(page.messages);
          setHasOlder(page.hasOlder);
          setOldestId(page.oldestId);
          setPageLoading(false);
          setConnected(true);
        }
        setClock(Date.now());
      };
      stream.onerror = async () => {
        if (disposed) return;
        setConnected(false);
        stream.close();
        try {
          const session = await fetch("/api/auth/protected/me", {
            cache: "no-store",
          });
          if (!disposed && (session.status === 401 || session.status === 404)) {
            window.location.assign("/login?next=/chat");
            return;
          }
        } catch {
          /* Retry when the connection returns. */
        }
        if (!disposed) timer = setTimeout(connect, 1500);
      };
    }
    connect();
    return () => {
      disposed = true;
      clearTimeout(timer);
      stream?.close();
    };
  }, [selected, before]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  function open(conversation) {
    if (conversation.id === selected) {
      setSidebar(false);
      return;
    }
    setPending(null);
    setPageCursors([]);
    setHasOlder(false);
    setOldestId(null);
    setPageLoading(false);
    sessionStorage.setItem("selectedChatId", conversation.id);
    setSelected(conversation.id);
    setAgentId(conversation.agentId);
    setMessages([]);
    setConnected(false);
    setError("");
    setDraft("");
    setSidebar(false);
  }

  function newChat() {
    setPending(null);
    setPageCursors([]);
    setHasOlder(false);
    setOldestId(null);
    setPageLoading(false);
    sessionStorage.removeItem("selectedChatId");
    setSelected("");
    setMessages([]);
    setConnected(false);
    setDraft("");
    setError("");
    setSidebar(false);
  }

  async function send(event) {
    event.preventDefault();
    const content = draft.trim();
    if (
      !content ||
      sending ||
      deleting ||
      loading ||
      viewingOlder ||
      pageLoading ||
      unfinished ||
      (selected && !connected && !pending) ||
      !agent?.modelConfigId
    )
      return;
    setSending(true);
    setError("");
    let operation = pending;
    if (
      !operation ||
      operation.content !== content ||
      operation.agentId !== agentId
    ) {
      operation = {
        id: crypto.randomUUID(),
        conversationId: selected || crypto.randomUUID(),
        content,
        agentId,
      };
      setPending(operation);
    }
    try {
      if (!selected) {
        const conversation = await api(base, {
          id: operation.conversationId,
          agentId,
        });
        setSelected(conversation.id);
        sessionStorage.setItem("selectedChatId", conversation.id);
      }
      await api(`${base}/${operation.conversationId}/messages`, {
        id: operation.id,
        content,
      });
      setDraft("");
      setPending(null);
      // Show immediate feedback until the authoritative Firestore snapshot arrives.
      setMessages((previous) =>
        previous.some((item) => item.id === operation.id)
          ? previous
          : [
              ...(previous.filter((item) => item.role === "user").length >= 100 ? previous.slice(2) : previous),
              { id: operation.id, role: "user", content, status: "completed" },
              {
                id: `${operation.id}-assistant`,
                role: "assistant",
                content: "",
                status: "streaming",
                updatedAt: new Date().toISOString(),
              },
            ],
      );
      await refresh();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSending(false);
    }
  }

  async function retry() {
    setSending(true);
    setError("");
    try {
      await api(
        `${base}/${selected}/messages/${last.id.replace(/-assistant$/, "")}/retry`,
        {},
      );
      setMessages((previous) =>
        previous.map((item) =>
          item.id === last.id
            ? {
                ...item,
                status: "streaming",
                content: "",
                sources: [],
                updatedAt: new Date().toISOString(),
              }
            : item,
        ),
      );
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSending(false);
    }
  }

  async function deleteChat(conversation) {
    if (!window.confirm(`Delete "${conversation.title}" and all its messages?`)) return;
    setDeleting(conversation.id);
    setError("");
    try {
      await api(`${base}/${conversation.id}`, undefined, "DELETE");
      setConversations((previous) => previous.filter((item) => item.id !== conversation.id));
      if (selected === conversation.id) newChat();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setDeleting("");
    }
  }

  async function renameChat(conversation) {
    const input = window.prompt("Rename conversation (up to 80 characters)", conversation.title);
    if (input === null) return;
    const title = input.trim();
    if (!title || title.length > 80) {
      setError("Enter a title between 1 and 80 characters.");
      return;
    }
    setRenaming(conversation.id);
    setError("");
    try {
      const result = await api(`${base}/${conversation.id}`, { title }, "PATCH");
      setConversations((items) => items.map((item) => item.id === conversation.id ? { ...item, title: result.title } : item));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setRenaming("");
    }
  }

  async function download(source) {
    try {
      const result = await api(
        `/api/protected/agents/${agentId}/files/${source.fileId}/download`,
      );
      window.location.assign(result.downloadUrl);
    } catch (failure) {
      setError(failure.message);
    }
  }

  async function logout() {
    try {
      await api("/api/auth/logout", {});
      window.location.assign("/login");
    } catch (failure) {
      setError(failure.message);
    }
  }

  return (
    <main className="flex h-dvh overflow-hidden bg-[#FAF9F5] text-[#171717]">
      {sidebar && (
        <button
          aria-label="Close history"
          className="fixed inset-0 z-20 bg-black/25 md:hidden"
          onClick={() => setSidebar(false)}
        />
      )}
      <aside
        className={`${sidebar ? "translate-x-0" : "-translate-x-full"} fixed z-30 flex h-full w-72 shrink-0 flex-col border-r border-[#D8D5CC] bg-[#F3F0E8] transition-transform md:static md:translate-x-0`}
      >
        <div className="flex items-center justify-between px-5 py-5">
          <Brand href="/agents" />
          <button
            className="md:hidden"
            onClick={() => setSidebar(false)}
            aria-label="Close menu"
          >
            <X size={20} />
          </button>
        </div>
        <div className="px-4">
          <button
            onClick={newChat}
            disabled={sending || Boolean(deleting)}
            className="flex w-full items-center justify-between rounded-lg bg-[#171717] px-4 py-3 text-sm font-semibold text-white hover:bg-[#343434] disabled:opacity-50"
          >
            New chat <Plus size={17} />
          </button>
        </div>
        <div className="mt-8 px-5 text-xs font-semibold uppercase tracking-wide text-[#77736A]">
          Conversations
        </div>
        <div className="mt-2 flex-1 overflow-y-auto px-3">
          {loading && (
            <div role="status" aria-label="Loading conversations" className="space-y-3 p-3 motion-safe:animate-pulse">
              {[0, 1, 2].map((item) => <div key={item} className="h-12 rounded-lg bg-[#E8E4DA]" />)}
            </div>
          )}
          {!loading && !conversations.length && (
            <p className="p-3 text-sm text-[#77736A]">No conversations yet.</p>
          )}
          {conversations.map((item) => (
            <div
              key={item.id}
              className={`mb-1 flex w-full min-w-0 items-center rounded-lg hover:bg-[#E8E4DA] ${selected === item.id ? "bg-[#E8E4DA]" : ""}`}
            >
              <button
                onClick={() => open(item)}
                disabled={sending || Boolean(deleting) || item.deleting}
                aria-current={selected === item.id ? "page" : undefined}
                className="flex min-w-0 flex-1 items-start gap-3 px-3 py-3 text-left disabled:opacity-60"
              >
              <MessageCircle
                size={16}
                className="mt-0.5 shrink-0 text-[#77736A]"
              />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">
                  {item.title}
                </span>
                <span className="block truncate text-xs text-[#77736A]">
                  {item.deleting ? "Deletion incomplete" : agents.find((a) => a._id === item.agentId)?.name || "Agent"}
                </span>
              </span>
              </button>
              <button
                type="button"
                onClick={() => renameChat(item)}
                disabled={Boolean(deleting) || Boolean(renaming) || item.deleting}
                aria-label={`Rename ${item.title}`}
                title="Rename chat"
                className="rounded-md p-2 text-[#77736A] hover:bg-[#DCD6CA] hover:text-[#171717] disabled:opacity-50"
              >
                <Pencil size={16} />
              </button>
              <button
                type="button"
                onClick={() => deleteChat(item)}
                disabled={sending || Boolean(deleting) || Boolean(renaming)}
                aria-label={`Delete ${item.title}`}
                title="Delete chat"
                className="mr-2 rounded-md p-2 text-[#77736A] hover:bg-[#DCD6CA] hover:text-[#A54839] disabled:opacity-50"
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
        <div className="space-y-1 border-t border-[#D8D5CC] p-4 text-sm">
          <Link
            href="/dashboard"
            className="flex items-center gap-2 rounded-md p-2 hover:bg-[#E8E4DA]"
          >
            <ArrowLeft size={16} /> Management workspace
          </Link>
          <button
            onClick={logout}
            className="flex w-full items-center gap-2 rounded-md p-2 text-[#776D69] hover:bg-[#E8E4DA]"
          >
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </aside>
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-16 items-center justify-between gap-3 border-b border-[#D8D5CC] px-4 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              className="md:hidden"
              onClick={() => setSidebar(true)}
              aria-label="Open history"
            >
              <Menu size={22} />
            </button>
            <Bot size={22} className="shrink-0 text-[#716584]" />
            <div className="min-w-0">
              <label
                htmlFor="chat-agent"
                className="block text-xs text-[#77736A]"
              >
                Chat with
              </label>
              <select
                id="chat-agent"
                value={agentId}
                disabled={Boolean(selected) || sending}
                onChange={(event) => setAgentId(event.target.value)}
                className="max-w-full bg-transparent text-sm font-semibold outline-none disabled:opacity-100"
              >
                <option value="">Select an agent</option>
                {agents.map((item) => (
                  <option key={item._id} value={item._id}>
                    {item.name}
                    {!item.modelConfigId ? " (draft)" : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {selected && !viewingOlder && (
            <span className="shrink-0 text-xs text-[#77736A]">
              <span
                className={`mr-1 inline-block h-2 w-2 rounded-full ${connected ? "bg-[#477A5A]" : "bg-[#B9904F]"}`}
              />
              {connected ? "Live" : "Connecting…"}
            </span>
          )}
        </header>
        <div className="flex-1 overflow-y-auto px-4 sm:px-8">
          {!loadingMessages && !messages.length && (
            <div className="mx-auto flex min-h-full max-w-xl flex-col items-center justify-center py-16 text-center">
              <div className="mb-5 grid h-16 w-16 place-items-center rounded-2xl border border-[#D8D5CC] bg-white text-[#716584]">
                <Bot size={32} />
              </div>
              <h1 className="text-3xl font-semibold tracking-tight">
                {agent
                    ? `Talk to ${agent.name}`
                    : "Your agents, in conversation"}
              </h1>
              <p className="mt-3 max-w-sm text-sm leading-6 text-[#77736A]">
                {agent?.description ||
                  "Choose an agent to ask questions and explore your knowledge base."}
              </p>
              {!loading && !agent?.modelConfigId && (
                <Link
                  className="mt-5 text-sm font-medium text-[#716584] underline"
                  href={agent ? `/agents/${agentId}` : "/agents"}
                >
                  Configure an agent to start chatting
                </Link>
              )}
            </div>
          )}
          <div className="mx-auto max-w-3xl space-y-8 py-8">
            {selected && (hasOlder || viewingOlder) && (
              <nav aria-label="Chat history pages" className="flex items-center justify-between gap-3 text-xs text-[#6B6A64]">
                <button type="button" disabled={!hasOlder || !oldestId || pageLoading || sending} onClick={() => { setPageLoading(true); setPageCursors((items) => [...items, oldestId]); }} className="rounded-md border border-[#D8D5CC] px-3 py-2 font-semibold hover:bg-[#E8E4DA] disabled:opacity-40">Older messages</button>
                <span>{viewingOlder ? "Earlier messages" : "Latest messages"}</span>
                <button type="button" disabled={!viewingOlder || pageLoading || sending} onClick={() => { setPageLoading(true); setPageCursors((items) => items.slice(0, -1)); }} className="rounded-md border border-[#D8D5CC] px-3 py-2 font-semibold hover:bg-[#E8E4DA] disabled:opacity-40">Newer messages</button>
              </nav>
            )}
            {loadingMessages ? <ChatSkeleton /> : messages.map((message) => (
              <article
                key={message.id}
                className={
                  message.role === "user"
                    ? "flex justify-end"
                    : "flex items-start gap-3"
                }
              >
                {message.role === "assistant" && (
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#E9E3F0] text-[#716584]">
                    <Bot size={19} />
                  </span>
                )}
                <div
                  className={
                    message.role === "user"
                      ? "max-w-[85%] rounded-2xl rounded-br-sm bg-[#E8E4DA] px-5 py-3"
                      : "min-w-0 flex-1 pt-1"
                  }
                >
                  {message.role === "assistant" && (
                    <div className="mb-2 text-xs font-semibold text-[#716584]">
                      {agent?.name || "Agent"}
                    </div>
                  )}
                  {message.content ? <MessageText content={message.content} /> :
                    message.status === "streaming" && <ThinkingIndicator />}
                  {message.status === "streaming" && message.content && (
                    <span aria-label="Generating response" className="ml-1 inline-block h-4 w-1 animate-pulse bg-[#716584]" />
                  )}
                  {message.sources?.length > 0 && (
                    <details className="mt-4">
                      <summary className="cursor-pointer text-xs font-semibold text-[#77736A]">
                        Sources ({message.sources.length})
                      </summary>
                      <div className="mt-2 space-y-2">
                        {message.sources.map((source) => (
                          <details
                            key={source.number}
                            className="rounded-lg border border-[#D8D5CC] bg-white/60 p-3"
                          >
                            <summary className="cursor-pointer text-sm font-medium">
                              <FileText size={14} className="mr-2 inline" /> [
                              {source.number}] {source.filename} · chunk{" "}
                              {source.chunkIndex + 1}
                            </summary>
                            <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-[#77736A]">
                              {source.excerpt}
                            </p>
                            <button
                              onClick={() => download(source)}
                              className="mt-2 text-xs font-semibold text-[#716584] underline"
                            >
                              Download source
                            </button>
                          </details>
                        ))}
                      </div>
                    </details>
                  )}
                  {message.id === last?.id &&
                    !viewingOlder && (message.status === "failed" || expired) && (
                      <div className="mt-3 flex items-center gap-3 text-sm text-[#A54839]">
                        <span>Response interrupted.</span>
                        <button
                          disabled={sending}
                          onClick={retry}
                          className="flex items-center gap-1 font-medium underline"
                        >
                          <RotateCw size={14} /> Retry
                        </button>
                      </div>
                    )}
                </div>
              </article>
            ))}
            <div ref={end} />
          </div>
        </div>
        <footer className="px-4 pb-5 pt-3 sm:px-8">
          <div className="mx-auto max-w-3xl">
            {error && (
              <div
                role="alert"
                className="mb-2 rounded-lg border border-[#DFA89E] bg-[#FFF2EE] p-3 text-sm text-[#A54839]"
              >
                {error}
              </div>
            )}
            <form
              onSubmit={send}
              className="flex items-end gap-3 rounded-2xl border border-[#D8D5CC] bg-white p-3 shadow-sm focus-within:border-[#716584]"
            >
              <textarea
                aria-label="Message"
                placeholder={
                  unfinished
                    ? "Waiting for response…"
                    : "Ask your agent a question…"
                }
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                rows={2}
                maxLength={12000}
                disabled={
                  sending ||
                  Boolean(deleting) ||
                  loading ||
                  viewingOlder ||
                  pageLoading ||
                  unfinished ||
                  (Boolean(selected) && !connected && !pending) ||
                  !agent?.modelConfigId
                }
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();
                    send(event);
                  }
                }}
                className="min-w-0 flex-1 resize-none px-2 py-1 text-sm leading-6 outline-none disabled:opacity-60"
              />
              <button
                aria-label="Send message"
                disabled={
                  sending ||
                  Boolean(deleting) ||
                  loading ||
                  viewingOlder ||
                  pageLoading ||
                  unfinished ||
                  (Boolean(selected) && !connected && !pending) ||
                  !draft.trim() ||
                  !agent?.modelConfigId
                }
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#716584] text-white hover:bg-[#594B6D] disabled:opacity-30"
              >
                <ArrowUp size={19} />
              </button>
            </form>
            <p className="mt-2 text-center text-[11px] text-[#77736A]">
              Enter to send · Shift + Enter for a new line
            </p>
          </div>
        </footer>
      </section>
    </main>
  );
}

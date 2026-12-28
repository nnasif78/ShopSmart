"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ApiError, apiRequest } from "@/lib/api";
import { authClient } from "@/lib/auth-client";

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleString();
}

export default function MessagesPage() {
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const user = session?.user;
  const role = String(user?.role || "customer").toLowerCase();
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState("");
  const [messages, setMessages] = useState([]);
  const [messageRefresh, setMessageRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [starting, setStarting] = useState(false);
  const [sending, setSending] = useState(false);
  const [sellerId, setSellerId] = useState("");
  const [content, setContent] = useState("");
  const [error, setError] = useState("");
  const [messageError, setMessageError] = useState("");
  const [signedOut, setSignedOut] = useState(false);

  const loadConversations = useCallback(async () => {
    const result = await apiRequest("/api/conversations");
    const nextConversations = Array.isArray(result.conversations) ? result.conversations : [];
    setConversations(nextConversations);
    setActiveId((current) => current && nextConversations.some((item) => item.id === current)
      ? current
      : nextConversations[0]?.id || "");
    return nextConversations;
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      if (sessionPending) return;
      if (!user) {
        setSignedOut(true);
        setLoading(false);
        return;
      }
      if (role !== "customer" && role !== "seller") {
        setError("Messaging is available to customer and seller accounts.");
        setLoading(false);
        return;
      }

      setLoading(true);
      setSignedOut(false);
      setError("");
      try {
        const result = await apiRequest("/api/conversations");
        if (active) {
          const nextConversations = Array.isArray(result.conversations) ? result.conversations : [];
          setConversations(nextConversations);
          setActiveId(nextConversations[0]?.id || "");
        }
      } catch (requestError) {
        if (active) {
          setError(requestError.message || "Unable to load conversations.");
          setSignedOut(requestError instanceof ApiError && requestError.status === 401);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, [role, sessionPending, user]);

  useEffect(() => {
    let active = true;
    async function loadMessages() {
      if (!activeId) {
        setMessages([]);
        return;
      }
      setMessagesLoading(true);
      setMessageError("");
      try {
        const result = await apiRequest(`/api/conversations/${encodeURIComponent(activeId)}/messages`);
        if (active) setMessages(Array.isArray(result.messages) ? result.messages : []);
      } catch (requestError) {
        if (active) setMessageError(requestError.message || "Unable to load messages.");
      } finally {
        if (active) setMessagesLoading(false);
      }
    }
    loadMessages();
    return () => { active = false; };
  }, [activeId, messageRefresh]);

  async function startConversation(event) {
    event.preventDefault();
    if (starting) return;
    setStarting(true);
    setError("");
    try {
      const result = await apiRequest("/api/conversations", {
        method: "POST",
        body: JSON.stringify({ sellerId: sellerId.trim() })
      });
      if (!result?.conversation?.id) throw new Error("The conversation service returned an incomplete response.");
      await loadConversations();
      setActiveId(result.conversation.id);
      setSellerId("");
    } catch (requestError) {
      setError(requestError.message || "Unable to start this conversation.");
    } finally {
      setStarting(false);
    }
  }

  async function sendMessage(event) {
    event.preventDefault();
    const trimmedContent = content.trim();
    if (!activeId || !trimmedContent || sending) return;
    setSending(true);
    setMessageError("");
    try {
      const result = await apiRequest(`/api/conversations/${encodeURIComponent(activeId)}/messages`, {
        method: "POST",
        body: JSON.stringify({ content: trimmedContent })
      });
      if (!result?.message?.id) throw new Error("The message service returned an incomplete response.");
      setMessages((current) => [...current, result.message]);
      setConversations((current) => current.map((conversation) => conversation.id === activeId
        ? { ...conversation, lastMessage: result.message.content, lastMessageAt: result.message.createdAt, updatedAt: result.message.createdAt }
        : conversation));
      setContent("");
    } catch (requestError) {
      setMessageError(requestError.message || "Unable to send this message.");
    } finally {
      setSending(false);
    }
  }

  const activeConversation = conversations.find((conversation) => conversation.id === activeId);

  if (sessionPending || loading) {
    return <main className="flex min-h-[70vh] items-center justify-center bg-slate-50 px-5"><p className="text-sm text-slate-500">Loading messages...</p></main>;
  }

  if (!user || signedOut || (role !== "customer" && role !== "seller")) {
    return (
      <main className="min-h-[70vh] bg-slate-50 px-5 py-12 sm:px-8">
        <section className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <h1 className="text-2xl font-bold tracking-tight text-[#071b3b]">Messages</h1>
          <p role="alert" className="mt-3 text-sm text-slate-600">{error || "Sign in with a customer or seller account to continue."}</p>
          {(!user || signedOut) && <Link href="/login" className="mt-6 inline-flex rounded-xl bg-[#071b3b] px-5 py-3 text-sm font-bold text-white hover:bg-orange-500">Sign in</Link>}
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-[70vh] bg-slate-50 px-5 py-8 sm:px-8 sm:py-12">
      <section className="mx-auto max-w-6xl">
        <p className="text-xs font-bold uppercase tracking-[.16em] text-orange-600">Customer and seller messages</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#071b3b]">Messages</h1>
        <p className="mt-2 text-sm text-slate-600">Messages are saved to your account. Refresh a conversation to check for new replies.</p>

        {error && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

        {role === "customer" && <form onSubmit={startConversation} className="mt-6 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-end sm:p-5">
          <label className="min-w-0 flex-1 text-xs font-semibold text-slate-600" htmlFor="seller-id">
            Start or open a seller conversation
            <span className="mt-1 block text-[11px] font-normal leading-5 text-slate-500">Enter the seller ID shown on an order. The server checks your purchase before opening the conversation.</span>
            <input id="seller-id" value={sellerId} onChange={(event) => setSellerId(event.target.value)} maxLength={24} placeholder="Seller ID" className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-orange-400" />
          </label>
          <button type="submit" disabled={starting || !sellerId.trim()} className="rounded-xl bg-[#071b3b] px-5 py-3 text-sm font-bold text-white transition hover:bg-orange-500 disabled:cursor-not-allowed disabled:bg-slate-300">{starting ? "Opening..." : "Open conversation"}</button>
        </form>}

        <div className="mt-6 grid min-h-[30rem] overflow-hidden rounded-2xl border border-slate-200 bg-white lg:grid-cols-[18rem_1fr]">
          <aside className="border-b border-slate-200 lg:border-b-0 lg:border-r">
            <h2 className="px-4 py-4 text-sm font-bold text-[#071b3b]">Your conversations</h2>
            {conversations.length === 0 ? (
              <p className="px-4 pb-5 text-xs leading-5 text-slate-500">No conversations yet. {role === "customer" ? "Open one with a seller from an order." : "Customer conversations will appear here."}</p>
            ) : <div className="max-h-64 overflow-y-auto lg:max-h-[38rem]">
              {conversations.map((conversation) => (
                <button key={conversation.id} type="button" onClick={() => setActiveId(conversation.id)} className={`block w-full border-t border-slate-100 px-4 py-3 text-left transition ${activeId === conversation.id ? "bg-orange-50" : "hover:bg-slate-50"}`}>
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">{role === "customer" ? "Seller" : "Customer"}</span>
                  <span className="mt-1 block break-all text-xs font-bold text-[#071b3b]">{conversation.otherParticipantId}</span>
                  <span className="mt-1 block truncate text-xs text-slate-500">{conversation.lastMessage || "No messages yet"}</span>
                  <span className="mt-1 block text-[10px] text-slate-400">{formatDate(conversation.lastMessageAt || conversation.updatedAt)}</span>
                </button>
              ))}
            </div>}
          </aside>

          <section className="flex min-h-[27rem] flex-col">
            {activeConversation ? <>
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-5">
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-[#071b3b]">Conversation with {role === "customer" ? "seller" : "customer"}</h2>
                  <p className="mt-1 break-all text-[11px] text-slate-500">{activeConversation.otherParticipantId}</p>
                </div>
                <button type="button" onClick={() => setMessageRefresh((current) => current + 1)} disabled={messagesLoading} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-[#102d58] hover:bg-slate-50 disabled:text-slate-300">Refresh messages</button>
              </header>
              {messageError && <p role="alert" className="mx-4 mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 sm:mx-5">{messageError}</p>}
              <div aria-live="polite" className="flex-1 space-y-3 overflow-y-auto px-4 py-5 sm:px-5">
                {messagesLoading ? <p className="text-xs text-slate-500">Loading conversation...</p> : messages.length === 0 ? <p className="text-center text-xs text-slate-500">No messages yet. Start the conversation below.</p> : messages.map((message) => {
                  const ownMessage = message.senderId === user.id;
                  return <article key={message.id} className={`max-w-[88%] rounded-2xl px-4 py-3 ${ownMessage ? "ml-auto bg-[#071b3b] text-white" : "bg-slate-100 text-slate-800"}`}>
                    <p className="whitespace-pre-wrap break-words text-sm">{message.content}</p>
                    <p className={`mt-2 text-[10px] ${ownMessage ? "text-blue-100/70" : "text-slate-400"}`}>{formatDate(message.createdAt)}</p>
                  </article>;
                })}
              </div>
              <form onSubmit={sendMessage} className="border-t border-slate-100 p-4 sm:p-5">
                <label className="sr-only" htmlFor="message-content">Message</label>
                <textarea id="message-content" value={content} onChange={(event) => setContent(event.target.value)} maxLength={2000} rows={3} placeholder="Write a message..." className="w-full resize-y rounded-xl border border-slate-200 px-3 py-3 text-sm text-slate-800 outline-none focus:border-orange-400" />
                <div className="mt-2 flex items-center justify-between gap-3">
                  <span className="text-[10px] text-slate-400">{content.length}/2000</span>
                  <button type="submit" disabled={sending || !content.trim()} className="rounded-xl bg-orange-500 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-orange-400 disabled:cursor-not-allowed disabled:bg-slate-300">{sending ? "Sending..." : "Send"}</button>
                </div>
              </form>
            </> : <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-slate-500">Select a conversation to view messages.</div>}
          </section>
        </div>
      </section>
    </main>
  );
}

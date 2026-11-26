import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { useAuth } from "./AuthContext.jsx";
import { messageService } from "../services/api.js";
import "../components/notifications/notifications.css";

/**
 * Live messaging without a socket (Vercel functions can't hold one open): poll a small
 * summary, then let the Messages page reload only when something changed.
 */
const MessageContext = createContext(null);

const POLL_INBOX_MS = 3000; // on the Messages page: replies appear almost at once
const POLL_VISIBLE_MS = 10000; // elsewhere: pop-ups for new messages
const POLL_HIDDEN_MS = 60000; // background tab
const MAX_POPUPS = 3;

const initials = (name) =>
  String(name || "CM").split(" ").filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

export function MessageProvider({ children }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const enabled = Boolean(user?.id && user.status === "approved" && !user.is_banned && ["buyer", "seller"].includes(user.role));
  const inboxPath = user?.role === "seller" ? "/seller/messages" : "/messages";
  const onInbox = pathname === inboxPath || pathname.startsWith(`${inboxPath}/`);

  const [unread, setUnread] = useState(0);
  const [latestId, setLatestId] = useState(null);
  const seen = useRef(null); // unread message ids already known; null until the first poll
  const onInboxRef = useRef(onInbox);
  onInboxRef.current = onInbox;

  const popUp = useCallback((message) => {
    const open = (t) => {
      toast.dismiss(t.id);
      navigate(`${inboxPath}?with=${encodeURIComponent(message.sender_id)}`);
    };
    toast.custom((t) => (
      <div className={t.visible ? "onc-toast-enter" : "onc-toast-leave"}>
        <button type="button" className="onc onc--toast msg-toast" onClick={() => open(t)}>
          <span className="onc-main">
            <span className="onc-app" aria-hidden="true">
              {message.sender_avatar ? <img src={message.sender_avatar} alt="" /> : initials(message.sender_name)}
            </span>
            <span className="onc-text">
              <span className="onc-title-row">
                <strong>{message.sender_name || "New message"}</strong>
                <time>now</time>
              </span>
              <span className="onc-body">{message.content}</span>
            </span>
          </span>
        </button>
      </div>
    ), { id: `message-${message.id}`, duration: 6000 });
  }, [inboxPath, navigate]);

  const poll = useCallback(async () => {
    if (!enabled) return;
    try {
      const { data } = await messageService.summary();
      setUnread(data.unread || 0);
      setLatestId(data.latest_id || null);
      const recent = data.recent_unread || [];
      // The Messages page shows new messages itself; elsewhere they pop up.
      if (seen.current && !onInboxRef.current) {
        recent.filter((message) => !seen.current.has(message.id)).slice(0, MAX_POPUPS).reverse().forEach(popUp);
      }
      seen.current = new Set([...(seen.current || []), ...recent.map((message) => message.id)]);
    } catch { /* offline or signed out; try again next tick */ }
  }, [enabled, popUp]);

  // A different account starts fresh (no pop-ups for messages that were already there).
  useEffect(() => {
    seen.current = null;
    setUnread(0);
    setLatestId(null);
  }, [user?.id]);

  useEffect(() => {
    if (!enabled) return undefined;
    let timer;
    const schedule = () => {
      clearTimeout(timer);
      const delay = document.visibilityState !== "visible" ? POLL_HIDDEN_MS : onInbox ? POLL_INBOX_MS : POLL_VISIBLE_MS;
      timer = setTimeout(async () => { await poll(); schedule(); }, delay);
    };
    const onVisible = () => { if (document.visibilityState === "visible") { poll(); schedule(); } };
    poll();
    schedule();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [enabled, onInbox, poll]);

  /** Marks a conversation read on the server, then refreshes the unread count. */
  const markConversationRead = useCallback(async (partnerId) => {
    if (!enabled || !partnerId) return;
    try {
      const { data } = await messageService.markRead(partnerId);
      if (data?.updated) await poll();
    } catch { /* the next poll corrects the count */ }
  }, [enabled, poll]);

  const value = useMemo(
    () => ({ unread, latestId, refresh: poll, markConversationRead }),
    [unread, latestId, poll, markConversationRead],
  );
  return <MessageContext.Provider value={value}>{children}</MessageContext.Provider>;
}

const fallback = { unread: 0, latestId: null, refresh: async () => {}, markConversationRead: async () => {} };
export const useMessages = () => useContext(MessageContext) || fallback;

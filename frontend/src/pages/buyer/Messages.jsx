import { useEffect, useMemo, useRef, useState } from "react";
import { MessageCircle, RefreshCw, Search, Store, XCircle } from "lucide-react";

import Navbar from "../../components/common/Navbar.jsx";
import Sidebar from "../../components/common/Sidebar.jsx";
import ChatWindow from "../../components/buyer/ChatWindow.jsx";
import { messageService, productService, stallService } from "../../services/api.js";
import { useAuth } from "../../context/AuthContext.jsx";
import { useCart } from "../../context/CartContext.jsx";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMessages } from "../../context/MessageContext.jsx";
import EmptyState from "../../components/ui/EmptyState.jsx";
import toast from "react-hot-toast";

import "./Messages.css";

const getArrayPayload = (payload, key) => {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.data?.[key])) return payload.data[key];
  if (Array.isArray(payload?.[key])) return payload[key];
  return [];
};

const getPartner = (conversation, currentUserId) => {
  if (conversation.partner) return conversation.partner;
  if (conversation.other_user) return conversation.other_user;
  if (conversation.profile) return conversation.profile;

  if (Array.isArray(conversation.participants)) {
    return (
      conversation.participants.find(
        (participant) => String(participant.id) !== String(currentUserId),
      ) || conversation.participants[0]
    );
  }

  return conversation;
};

const getPartnerId = (conversation, currentUserId) => {
  const partner = getPartner(conversation, currentUserId);
  return (
    partner?.id ||
    conversation.partner_id ||
    conversation.other_user_id ||
    conversation.receiver_id ||
    conversation.user_id
  );
};

const getPartnerName = (partner) =>
  partner?.full_name || partner?.name || partner?.username || "Campus seller";

const getInitials = (name) =>
  String(name || "CM")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

const getLastMessage = (conversation) => {
  const last = conversation.last_message || conversation.latest_message;
  if (typeof last === "string") return last;
  return (
    last?.content ||
    last?.text ||
    conversation.last_message_content ||
    "Start a conversation"
  );
};

const getConversationTime = (conversation) => {
  const value =
    conversation.last_message?.created_at ||
    conversation.latest_message?.created_at ||
    conversation.updated_at ||
    conversation.created_at;
  if (!value) return "";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const today = new Date();

  if (date.toDateString() === today.toDateString()) {
    return date.toLocaleTimeString("en-PH", {
      hour: "numeric",
      minute: "2-digit",
    });
  }

  return date.toLocaleDateString("en-PH", { month: "short", day: "numeric" });
};

/** Whether this tab is in front, kept up to date (a chat is only "read" when it can be seen). */
const usePageVisible = () => {
  const [visible, setVisible] = useState(() => document.visibilityState === "visible");
  useEffect(() => {
    const update = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return visible;
};

export default function Messages({ sellerMode = false }) {
  const { user } = useAuth();
  const { latestId, markConversationRead } = useMessages();
  const pageVisible = usePageVisible();
  // Open a specific chat from a link: /messages?with=<userId> (pop-ups) or /messages/:partnerId.
  const { partnerId: routePartnerId } = useParams();
  const [searchParams] = useSearchParams();
  const wantedPartnerId = searchParams.get("with") || routePartnerId || null;
  const openedWanted = useRef(null);
  const selectedPartnerId = useRef(null);
  const lastLatestId = useRef(latestId);
  const isSeller = sellerMode || user?.role === "seller";
  const [suggestedStalls, setSuggestedStalls] = useState([]);
  useEffect(() => {
    if (isSeller) return undefined;
    let active = true;
    stallService.getAll().then(({ data }) => {
      const list = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
      if (active) setSuggestedStalls(list.slice(0, 3));
    }).catch(() => {});
    return () => { active = false; };
  }, [isSeller]);
  const [conversations, setConversations] = useState([]);
  const [selectedConversation, setSelectedConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [conversationLoading, setConversationLoading] = useState(true);
  const [messageLoading, setMessageLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [messageError, setMessageError] = useState("");
  const [query, setQuery] = useState("");
  const requestSequence = useRef(0);
  const [pinnedProduct, setPinnedProduct] = useState(null);
  const [ordering, setOrdering] = useState(false);
  const { addItem } = useCart();
  const navigate = useNavigate();

  // The product this conversation is about: the latest message that mentions one.
  const productId = useMemo(() => {
    const tagged = [...messages].filter((m) => m.product_id).sort((a, b) => new Date(b.sent_at || b.created_at) - new Date(a.sent_at || a.created_at));
    return tagged[0]?.product_id || null;
  }, [messages]);
  useEffect(() => {
    if (!productId) { setPinnedProduct(null); return undefined; }
    let active = true;
    productService.getPreview(productId)
      .then(({ data }) => { if (active) setPinnedProduct(data); })
      .catch(() => { if (active) setPinnedProduct(null); });
    return () => { active = false; };
  }, [productId]);

  const orderPinned = async (product) => {
    try {
      setOrdering(true);
      await addItem(product);
      toast.success(`${product.name} added to your cart`);
      navigate("/cart");
    } catch (err) {
      toast.error(err.response?.data?.error || "Couldn't add this to your cart");
    } finally {
      setOrdering(false);
    }
  };

  // `silent`: a live update in the background, with no spinners and no error banner.
  const loadConversations = async ({ background = false, silent = false } = {}) => {
    if (!user) return;

    try {
      if (!silent) {
        background ? setRefreshing(true) : setConversationLoading(true);
        setError("");
      }
      const { data } = await messageService.getConversations();
      setConversations(getArrayPayload(data, "conversations"));
      setError("");
    } catch (requestError) {
      if (!silent) {
        setError(
          requestError.response?.data?.error ||
            requestError.message ||
            "We could not load your conversations.",
        );
      }
    } finally {
      if (!silent) {
        setConversationLoading(false);
        setRefreshing(false);
      }
    }
  };

  /** Reloads the open chat in place (new messages appear without clearing the thread). */
  const reloadOpenThread = async () => {
    const partnerId = selectedPartnerId.current;
    if (!partnerId) return;
    const requestId = requestSequence.current;
    try {
      const { data } = await messageService.getMessages(partnerId);
      if (requestId === requestSequence.current && selectedPartnerId.current === partnerId) {
        setMessages(getArrayPayload(data, "messages"));
      }
    } catch { /* keep what is shown; the next change tries again */ }
  };

  // Live updates: the message poll saw a newer message somewhere, so refresh the inbox and open chat.
  useEffect(() => {
    if (!user || latestId === lastLatestId.current) return;
    lastLatestId.current = latestId;
    loadConversations({ silent: true });
    reloadOpenThread();
  }, [latestId]);

  useEffect(() => {
    if (user) loadConversations();
    else setConversationLoading(false);
  }, [user?.id]);

  const visibleConversations = useMemo(() => {
    const searchTerm = query.trim().toLowerCase();
    if (!searchTerm) return conversations;

    return conversations.filter((conversation) => {
      const partner = getPartner(conversation, user?.id);
      return [
        getPartnerName(partner),
        partner?.stall_name,
        getLastMessage(conversation),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(searchTerm);
    });
  }, [conversations, query, user?.id]);

  const handleSelectConversation = async (conversation) => {
    const partner = getPartner(conversation, user?.id);
    const partnerId = getPartnerId(conversation, user?.id);
    if (!partnerId) {
      toast.error("This conversation is missing a partner ID");
      return;
    }

    const requestId = ++requestSequence.current;
    selectedPartnerId.current = partnerId;
    setSelectedConversation({ conversation, partner, partnerId });
    setMessages([]);
    setMessageLoading(true);
    setMessageError("");

    try {
      const { data } = await messageService.getMessages(partnerId);
      if (requestId === requestSequence.current) {
        setMessages(getArrayPayload(data, "messages"));
      }
    } catch (requestError) {
      if (requestId === requestSequence.current) {
        setMessageError(
          requestError.response?.data?.error ||
            requestError.message ||
            "We could not load this conversation.",
        );
      }
    } finally {
      if (requestId === requestSequence.current) setMessageLoading(false);
    }
  };

  useEffect(() => {
    if (!conversations.length) return;
    // A link asked for this chat: open it once (later live updates must not pull the user back).
    if (wantedPartnerId && openedWanted.current !== wantedPartnerId) {
      const wanted = conversations.find((conversation) => String(getPartnerId(conversation, user?.id)) === String(wantedPartnerId));
      if (wanted) {
        openedWanted.current = wantedPartnerId;
        handleSelectConversation(wanted);
        return;
      }
    }
    if (!selectedConversation && window.matchMedia("(min-width: 900px)").matches) {
      handleSelectConversation(conversations[0]);
    }
  }, [conversations, wantedPartnerId]);

  // The open chat counts as read while the page is in front, including messages that arrive live.
  useEffect(() => {
    const partnerId = selectedConversation?.partnerId;
    if (!partnerId || !pageVisible) return;
    const fromPartner = (message) => String(message.sender_id) === String(partnerId);
    if (!messages.some((message) => fromPartner(message) && !message.read_status)) return;
    markConversationRead(partnerId);
    setMessages((current) => current.map((message) => (fromPartner(message) ? { ...message, read_status: true } : message)));
    setConversations((current) => current.map((conversation) => (
      String(getPartnerId(conversation, user?.id)) === String(partnerId) ? { ...conversation, unread_count: 0 } : conversation
    )));
  }, [messages, selectedConversation?.partnerId, pageVisible]);

  const retryMessages = () => {
    if (selectedConversation) {
      handleSelectConversation(selectedConversation.conversation);
    }
  };

  const handleSendMessage = async (content) => {
    if (!selectedConversation?.partnerId || sending) return false;

    try {
      setSending(true);
      const { data } = await messageService.send({
        receiver_id: selectedConversation.partnerId,
        content,
      });
      const responseMessage = data?.data || data?.message || data;
      const sentMessage =
        responseMessage && typeof responseMessage === "object"
          ? responseMessage
          : {};

      setMessages((current) => [
        ...current,
        {
          ...sentMessage,
          id: sentMessage?.id || `local-${Date.now()}`,
          content: sentMessage?.content || content,
          sender_id: sentMessage?.sender_id || user.id,
          created_at: sentMessage?.created_at || new Date().toISOString(),
        },
      ]);

      setConversations((current) =>
        current.map((conversation) =>
          String(getPartnerId(conversation, user?.id)) ===
          String(selectedConversation.partnerId)
            ? {
                ...conversation,
                last_message: {
                  content,
                  created_at: new Date().toISOString(),
                },
                updated_at: new Date().toISOString(),
              }
            : conversation,
        ),
      );
      return true;
    } catch (requestError) {
      toast.error(
        requestError.response?.data?.error ||
          requestError.message ||
          "Message could not be sent",
      );
      return false;
    } finally {
      setSending(false);
    }
  };

  const closeMobileConversation = () => {
    requestSequence.current += 1;
    selectedPartnerId.current = null;
    setSelectedConversation(null);
    setMessages([]);
    setMessageError("");
  };

  const inboxEmpty = !conversationLoading && !error && !conversations.length && !selectedConversation;

  return (
    <div
      className={
        isSeller ? "dashboard-layout seller-messages-shell" : "messages-shell"
      }
    >
      {isSeller ? <Sidebar hideTabbar={Boolean(selectedConversation)} /> : <Navbar />}

      <main
        className={
          isSeller ? "dashboard-main seller-messages-main" : "messages-page"
        }
      >
        <header
          className={`messages-page-header ${
            isSeller ? "topbar seller-messages-header" : ""
          }`}
        >
          <div>
            <span>
              {isSeller ? "Seller conversations" : "Campus conversations"}
            </span>

            <h1>Messages</h1>

            <p>
              {isSeller
                ? "Answer buyer questions and coordinate orders in one place."
                : "Ask sellers questions and coordinate your orders in one place."}
            </p>
          </div>
          <button
            type="button"
            className="messages-refresh-btn"
            onClick={() => loadConversations({ background: true })}
            disabled={conversationLoading || refreshing}
          >
            <RefreshCw className={refreshing ? "is-spinning" : ""} size={15} />
            <span className="cm-btn-label">{refreshing ? "Refreshing…" : "Refresh"}</span>
          </button>
        </header>

        {inboxEmpty ? (
          <section className="messages-empty" aria-label="Inbox">
            <span className="messages-empty-icon" aria-hidden="true"><MessageCircle /></span>
            <h2>No conversations yet</h2>
            <p>{isSeller
              ? "When a buyer asks about one of your products, the conversation shows up here and you'll get a notification."
              : "Questions about sizes, stock or pickup times? Open a product and tap “Message seller”. The chat shows up here."}</p>
            {!isSeller && (
              <>
                <Link to="/browse" className="btn btn-primary">Browse products</Link>
                {suggestedStalls.length > 0 && (
                  <div className="messages-suggest">
                    <p>Or visit a stall to see what they sell:</p>
                    <ul>
                      {suggestedStalls.map((stall) => (
                        <li key={stall.id}>
                          <Link to={`/stalls/${stall.id}`}>
                            <span className="messages-suggest-logo" aria-hidden="true">{stall.logo_url ? <img src={stall.logo_url} alt="" /> : <Store />}</span>
                            <span><strong>{stall.name}</strong><small>{stall.location || "CSUCC campus"}</small></span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </section>
        ) : (
        <section
          className={`messages-layout ${
            isSeller ? "seller-messages-layout" : ""
          } ${selectedConversation ? "has-selection" : ""}`}
        >
          <aside className="conversation-panel" aria-label="Conversations">
            <div className="conversation-panel-header">
              <div>
                <strong>Inbox</strong>
                <span>{conversations.length}</span>
              </div>
              <label className="conversation-search">
                <Search size={15} />
                <span className="sr-only">Search conversations</span>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search messages"
                />
              </label>
            </div>

            <div className="conversation-list">
              {conversationLoading ? (
                <ConversationSkeleton />
              ) : error ? (
                <div className="conversation-state is-error">
                  <XCircle />
                  <strong>Inbox unavailable</strong>
                  <p>{error}</p>
                  <button type="button" onClick={() => loadConversations()}>
                    Try again
                  </button>
                </div>
              ) : !conversations.length ? (
                <EmptyState compact illustration="chat" title="No conversations yet"
                  description={isSeller ? "Buyer questions will appear here when someone contacts your stall." : "Open a product and tap “Message seller” to ask about it."}
                  action={isSeller ? undefined : { label: "Browse products", to: "/browse" }} />
              ) : !visibleConversations.length ? (
                <div className="conversation-state compact">
                  <Search />
                  <strong>No matches</strong>
                  <p>Try another seller name.</p>
                </div>
              ) : (
                visibleConversations.map((conversation, index) => {
                  const partner = getPartner(conversation, user?.id);
                  const partnerId = getPartnerId(conversation, user?.id);
                  const partnerName = getPartnerName(partner);
                  const unread = Number(conversation.unread_count || 0);
                  const active =
                    String(selectedConversation?.partnerId) ===
                    String(partnerId);

                  return (
                    <button
                      type="button"
                      className={`conversation-row ${active ? "active" : ""}`}
                      key={conversation.id || partnerId || index}
                      onClick={() => handleSelectConversation(conversation)}
                    >
                      <span className="conversation-avatar">
                        {partner?.avatar_url || partner?.profile_image ? (
                          <img
                            src={partner.avatar_url || partner.profile_image}
                            alt=""
                          />
                        ) : (
                          getInitials(partnerName)
                        )}
                      </span>
                      <span className="conversation-copy">
                        <span>
                          <strong>{partnerName}</strong>
                          <time>{getConversationTime(conversation)}</time>
                        </span>
                        <span>
                          <small>{getLastMessage(conversation)}</small>
                          {unread > 0 && (
                            <em>{unread > 99 ? "99+" : unread}</em>
                          )}
                        </span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          <div className="message-content-panel">
            {selectedConversation ? (
              <ChatWindow
                partner={selectedConversation.partner}
                messages={messages}
                currentUserId={user?.id}
                loading={messageLoading}
                error={messageError}
                sending={sending}
                onRetry={retryMessages}
                onBack={closeMobileConversation}
                onSendMessage={handleSendMessage}
                viewerRole={isSeller ? "seller" : "buyer"}
                pinnedProduct={pinnedProduct}
                onOrderProduct={isSeller ? undefined : orderPinned}
                ordering={ordering}
              />
            ) : (
              <EmptyState className="message-welcome-empty" illustration="chat"
                title={conversations.length ? "Pick a conversation" : "Your inbox is ready"}
                description={conversations.length
                  ? (isSeller ? "Choose a buyer to read and reply." : "Choose a seller on the left to continue chatting.")
                  : (isSeller ? "When buyers message your stall, you'll reply from here." : "Questions about sizes, stock or pickup times? Message a seller from any product page.")}
                action={!conversations.length && !isSeller ? { label: "Find something to ask about", to: "/browse" } : undefined} />
            )}
          </div>
        </section>
        )}
      </main>
    </div>
  );
}

function ConversationSkeleton() {
  return (
    <div className="conversation-skeleton" aria-label="Loading conversations">
      {[0, 1, 2, 3, 4].map((item) => (
        <div key={item}>
          <span className="skeleton" />
          <div>
            <i className="skeleton" />
            <i className="skeleton" />
          </div>
        </div>
      ))}
    </div>
  );
}

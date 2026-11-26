import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Sidebar from "../../components/common/Sidebar.jsx";
import api from "../../services/api.js";
import StallMapEditor from "../../components/map/StallMapEditor.jsx";
import "../../components/map/StallMapEditor.css";
import eventService from "../../services/eventService.js";
import toast from "react-hot-toast";
import { CalendarDays, MapPin, ArrowUpRight, Plus, Search, Store, CalendarCheck, LayoutGrid, ArrowRight, Trash2, TriangleAlert } from "lucide-react";
import { useAuth } from "../../context/AuthContext.jsx";
import { can } from "../../utils/adminAccess.js";
import "./AdminWorkspace.css";
import EmptyState from "../../components/ui/EmptyState.jsx";
import { Modal } from "../../components/common/Ui.jsx";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
const eventStatus = (event) => {
  const start = String(event.start_date || event.date || "").slice(0, 10);
  const end = String(event.end_date || event.date || "").slice(0, 10);
  return end < today() ? "Past" : start > today() ? "Upcoming" : "Today";
};
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const prettyDate = (value, options = { month: "short", day: "numeric", year: "numeric" }) => {
  const date = new Date(String(value).slice(0, 10) + "T12:00:00");
  return Number.isNaN(date.getTime()) ? "Date to be announced" : date.toLocaleDateString("en-PH", options);
};
export default function AdminEvents() {
  const { eventId } = useParams();
  const [events, setEvents] = useState([]);
  const [event, setEvent] = useState(null);
  const [stalls, setStalls] = useState([]);
  const [approved, setApproved] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All events");
  const [sort, setSort] = useState("newest");
  const { user } = useAuth();
  const canManage = can(user, "marketplace");
  const [deleting, setDeleting] = useState(null); // the event waiting for "Delete event" to be confirmed
  const [removing, setRemoving] = useState(false);
  const load = async () => {
    setLoading(true); setError("");
    try {
      if (eventId) {
        const [e, s, a] = await Promise.all([eventService.getOne(eventId), eventService.getStalls(eventId),
          eventService.getApplications({ status: "approved" }).catch(() => ({ data: [] }))]);
        setApproved(Array.isArray(a.data) ? a.data : []);
        setEvent(e.data); setStalls(s.data.map((item, index) => ({ ...item, stall_number: item.stall_number || index + 1, size: item.size || "3m x 3m", price: Number(item.price || 0) })));
      } else { setEvents((await eventService.getAll()).data); }
    } catch (err) { setError(err.response?.data?.error || "Unable to load events. Please retry."); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [eventId]);
  const create = async (e) => {
    e.preventDefault(); const payload = Object.fromEntries(new FormData(e.currentTarget)); setSaving(true);
    try { await api.post("/admin/events", payload); setCreating(false); toast.success("Event created"); await load(); }
    catch (err) { toast.error(err.response?.data?.error || "Unable to create event"); }
    finally { setSaving(false); }
  };
  const remove = async () => {
    setRemoving(true);
    try {
      await api.delete(`/admin/events/${deleting.id}`);
      setEvents((list) => list.filter((item) => item.id !== deleting.id));
      toast.success(`${deleting.name} deleted`);
      setDeleting(null);
    } catch (err) { toast.error(err.response?.data?.error || "Unable to delete this event"); }
    finally { setRemoving(false); }
  };
  // Upcoming events with sellers waiting or placed can't be deleted (the server checks too).
  const deleteBlocked = (e) => !(e.ended ?? eventStatus(e) === "Past") && Number(e.active_applications || 0) > 0;
  const visibleEvents = events.filter((e) => 
    (filter === "All events" || eventStatus(e) === filter) &&
    (e.name + " " + e.location).toLowerCase().includes(query.toLowerCase())
  ).sort((a, b) => sort === "name" ? a.name.localeCompare(b.name) : sort === "oldest" ? String(a.date).localeCompare(String(b.date)) : String(b.date).localeCompare(String(a.date)));
  return <div className="dashboard-layout admin-shell"><Sidebar /><main className="dashboard-main admin-workspace">
    <div className="topbar">
      <div className="topbar-left"><div className="topbar-titles">
        <h1>{eventId ? (event?.name || "Stall map") : "Events"}</h1>
        <p>{eventId ? [event?.date && prettyDate(event.date), event?.location].filter(Boolean).join(" · ") || "Stall map" : "Plan campus fairs and organize their stall spaces."}</p>
      </div></div>
      <div className="topbar-right">
        {!eventId && <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreating(true)} disabled={loading || !!error}><Plus size={16} /> Create event</button>}
      </div>
    </div>
    <div className="dashboard-content">
      {loading ? <p role="status">Loading events…</p> : error ? <div role="alert" className="card admin-panel"><p>{error}</p><button className="btn btn-outline" onClick={load}>Retry</button></div> : eventId ? <StallMapEditor key={event.id + ":" + (event.layout_version || 0)} event={event} stalls={stalls} applications={approved} /> : <>
        <section className="admin-event-summary" aria-label="Event overview">
          {[
            { label: "Total events", value: events.length, icon: CalendarDays, note: "Across your campus" },
            { label: "Upcoming", value: events.filter((e) => eventStatus(e) === "Upcoming").length, icon: CalendarCheck, note: "Next on the calendar" },
            { label: "Stall spaces", value: events.reduce((sum, e) => sum + Number(e.stall_count || 0), 0), icon: Store, note: "Across all event layouts" },
          ].map(({ label, value, icon: Icon, note }) => <div className="admin-summary-item" key={label}><span className="admin-summary-icon"><Icon size={21} /></span><div><span>{label}</span><strong>{value.toLocaleString()}</strong><small>{note}</small></div></div>)}
        </section>

        <section className="admin-event-collection" aria-label="Campus events">
          <div className="admin-collection-heading"><div><h2>Event directory <span>{events.length}</span></h2><p>A little planning. A thriving campus marketplace.</p></div></div>
          <div className="admin-event-controls"><div className="admin-event-tabs" aria-label="Filter events">{["All events", "Upcoming", "Today", "Past"].map((item) => <button key={item} aria-pressed={filter === item} className={filter === item ? "active" : ""} onClick={() => setFilter(item)}>{item}</button>)}</div><div className="admin-event-search"><Search size={17} /><input aria-label="Search events" placeholder="Search events or places" value={query} onChange={(e) => setQuery(e.target.value)} /></div><select className="admin-event-sort" aria-label="Sort events" value={sort} onChange={(e) => setSort(e.target.value)}><option value="newest">Latest first</option><option value="oldest">Earliest first</option><option value="name">Name A-Z</option></select></div>
          <div className="admin-event-grid">{visibleEvents.map((e) => <article className="admin-event-card" key={e.id}>
            <div className="admin-event-cover"><div className="admin-cover-fallback"><CalendarDays size={46} strokeWidth={1} /><span>CAMPUS MARKET EVENTS</span></div>{e.image_url && <img src={e.image_url} alt="" loading="lazy" onError={(event) => { event.currentTarget.style.display = "none"; }} />}<span className={"admin-event-status status-" + eventStatus(e).toLowerCase()}><i />{eventStatus(e)}</span><div className="admin-date-tile"><span>{prettyDate(e.date, { month: "short" })}</span><strong>{prettyDate(e.date, { day: "numeric" })}</strong></div></div>
            <div className="admin-event-body"><p className="admin-event-date"><CalendarDays size={14} />{prettyDate(e.date)}</p><h3>{e.name}</h3><p className="admin-event-location"><MapPin size={15} />{e.location}</p><p className="admin-event-description">{e.description || "A new opportunity to connect your campus community."}</p><div className="admin-event-footer"><span><LayoutGrid size={16} /><strong>{e.stall_count || 0}</strong> {e.stall_count === 1 ? "space" : "spaces"}</span><div className="admin-event-actions">{canManage && <button type="button" className="admin-event-delete" onClick={() => setDeleting(e)} title="Delete event" aria-label={`Delete ${e.name}`}><Trash2 size={16} /></button>}<Link to={"/admin/events/" + e.id + "/map"}>Manage layout <ArrowUpRight size={17} /><span className="sr-only"> for {e.name}</span></Link></div></div></div>
          </article>)}</div>
          {!visibleEvents.length && <EmptyState illustration={events.length ? "search" : "calendar"} title={events.length ? "No events found" : "Your next campus event starts here"} description={events.length ? "Try a different search or filter to find your event." : "Create an event, then organize its spaces with the stall map."} action={events.length ? { label: "Clear filters", onClick: () => { setQuery(""); setFilter("All events"); } } : { label: "Create event", onClick: () => setCreating(true) }} />}
          <p className="admin-directory-count" role="status">Showing {visibleEvents.length} of {events.length} events</p>
        </section>
      </>}
    </div></main>
    <Modal open={Boolean(deleting)} onClose={() => !removing && setDeleting(null)} title="Delete this event?" maxWidth={480} className="ae-modal">
      {deleting && <div className="ae-delete">
        <p className="ae-delete-event"><strong>{deleting.name}</strong><span>{prettyDate(deleting.date)} · {deleting.location}</span></p>
        {deleteBlocked(deleting) ? <>
          <p className="ae-delete-warn" role="alert"><TriangleAlert size={18} /> <span>{plural(Number(deleting.active_applications), "seller")} {Number(deleting.active_applications) === 1 ? "has" : "have"} applied to this upcoming event. Reject {Number(deleting.active_applications) === 1 ? "that application" : "those applications"} in <Link to="/admin/applications">Event applications</Link> first, or delete the event after it's over.</span></p>
          <div className="admin-form-actions"><button type="button" className="btn btn-primary" onClick={() => setDeleting(null)}>OK</button></div>
        </> : <>
          <p>This permanently removes:</p>
          <ul>
            <li>the event and its page;</li>
            <li>its stall map ({plural(Number(deleting.stall_count || 0), "space")});</li>
            <li>every seller application for it{Number(deleting.active_applications) ? ` (${Number(deleting.active_applications)} approved or pending)` : ""}. Sellers will no longer see it in their history.</li>
          </ul>
          <p className="ae-delete-note">This can't be undone.</p>
          <div className="admin-form-actions"><button type="button" className="btn btn-ghost" onClick={() => setDeleting(null)} disabled={removing}>Cancel</button><button type="button" className="btn btn-danger" onClick={remove} disabled={removing}><Trash2 size={16} /> {removing ? "Deleting…" : "Delete event"}</button></div>
        </>}
      </div>}
    </Modal>
    <Modal open={creating} onClose={() => !saving && setCreating(false)} title="Create a campus event" maxWidth={620} className="ae-modal">
      <form className="admin-panel ae-form" onSubmit={create}><p className="ae-form-lede">Start with the details. You can plan the stall layout right after.</p><div className="admin-form-fields"><label>Event name<input name="name" placeholder="e.g. Student Enterprise Fair" required maxLength={120} autoFocus /></label><label>Date<input name="date" type="date" required /></label><label className="admin-field-wide">Location<input name="location" placeholder="Where will the event take place?" required maxLength={200} /></label><label className="admin-field-wide">Description <span className="admin-optional">Optional</span><textarea name="description" placeholder="Tell students what to expect..." rows={3} maxLength={2000} /></label></div><div className="admin-form-actions"><button type="button" className="btn btn-ghost" onClick={() => setCreating(false)} disabled={saving}>Cancel</button><button className="btn btn-primary" disabled={saving}>{saving ? "Creating..." : "Create event"}<ArrowRight size={16} /></button></div></form>
    </Modal>
  </div>;
}

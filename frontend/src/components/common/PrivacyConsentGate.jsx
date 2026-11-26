import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import toast from "react-hot-toast";
import { useAuth } from "../../context/AuthContext.jsx";
import { authService } from "../../services/api.js";
import "../../pages/PrivacyNotice.css";

/**
 * Signed-in people who haven't accepted the current Privacy Notice (accounts made before it,
 * or after it changes) must accept it before using the app. The notice page itself stays readable.
 */
export default function PrivacyConsentGate() {
  const { user, updateUser, logout } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const acceptRef = useRef(null);
  const open = user?.privacy_current === false && pathname !== "/privacy";

  useEffect(() => { if (open) acceptRef.current?.focus(); }, [open]);
  if (!open) return null;

  const accept = async () => {
    setBusy(true);
    try {
      const { data } = await authService.acceptPrivacy();
      updateUser(data);
    } catch (err) {
      toast.error(err.response?.data?.error || "Couldn't save your answer. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pn-gate" role="dialog" aria-modal="true" aria-labelledby="pn-gate-title" aria-describedby="pn-gate-body">
      <div className="pn-gate-card">
        <h2 id="pn-gate-title"><ShieldCheck aria-hidden="true" /> Before you continue</h2>
        <div id="pn-gate-body">
          <p>Campus Market has a Privacy Notice under the Data Privacy Act of 2012. It explains:</p>
          <ul>
            <li>what we collect, such as your name, campus ID, orders and messages;</li>
            <li>who can see it and why;</li>
            <li>your rights, and how to ask for a copy or a correction.</li>
          </ul>
        </div>
        <Link to="/privacy">Read the Privacy Notice</Link>
        <div className="pn-gate-actions">
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={async () => { await logout(); navigate("/"); }}>Sign out</button>
          <button ref={acceptRef} type="button" className="btn btn-primary" disabled={busy} onClick={accept}>{busy ? "Saving…" : "I have read it and agree"}</button>
        </div>
      </div>
    </div>
  );
}

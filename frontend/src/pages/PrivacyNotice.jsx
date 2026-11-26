import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import toast from "react-hot-toast";
import Navbar from "../components/common/Navbar.jsx";
import Footer from "../components/common/Footer.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { authService } from "../services/api.js";
import "./PrivacyNotice.css";

/**
 * Privacy Notice (Data Privacy Act of 2012, RA 10173).
 * When this text changes: update NOTICE_DATE here and PRIVACY_NOTICE_VERSION in
 * backend/src/config/privacy.js (same date), so everyone is asked to accept the new version.
 */
export const NOTICE_DATE = "November 27, 2026";

// Who answers privacy requests. Set VITE_PRIVACY_CONTACT (e.g. the CSUCC Data Protection Officer's email) on the website project.
const CONTACT = import.meta.env.VITE_PRIVACY_CONTACT || "";

const SECTIONS = [
  { id: "collect", title: "What we collect" },
  { id: "why", title: "Why we use it" },
  { id: "who", title: "Who can see it" },
  { id: "where", title: "Where it is kept, and for how long" },
  { id: "protect", title: "How we protect it" },
  { id: "rights", title: "Your rights" },
  { id: "changes", title: "Changes to this notice" },
];

/** Accept bar for signed-in people who haven't accepted this version yet. */
function AcceptPanel() {
  const { updateUser, logout } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const accept = async () => {
    setBusy(true);
    try {
      const { data } = await authService.acceptPrivacy();
      updateUser(data);
      toast.success("Thanks! You can continue using Campus Market.");
      navigate(-1);
    } catch (err) {
      toast.error(err.response?.data?.error || "Couldn't save your answer. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="pn-accept" role="region" aria-label="Accept the Privacy Notice">
      <p>To keep using Campus Market, please confirm that you have read this notice and agree to how your information is used.</p>
      <div>
        <button type="button" className="btn btn-ghost" onClick={async () => { await logout(); navigate("/"); }} disabled={busy}>Sign out</button>
        <button type="button" className="btn btn-primary" onClick={accept} disabled={busy}>{busy ? "Saving…" : "I have read it and agree"}</button>
      </div>
    </div>
  );
}

export default function PrivacyNotice() {
  const { user } = useAuth();
  const needsConsent = user?.privacy_current === false;

  return (
    <div className="home">
      <Navbar />
      <main className="home-wrap pn-page">
        <header className="pn-head">
          <span className="pn-icon" aria-hidden="true"><ShieldCheck /></span>
          <div>
            <p className="cm-eyebrow">Data Privacy Act of 2012 (RA 10173)</p>
            <h1>Privacy Notice</h1>
            <p className="pn-updated">Last updated {NOTICE_DATE}</p>
          </div>
        </header>

        <p className="pn-lead">
          Campus Market is an online marketplace for students, faculty and employees of Caraga State University – Cabadbaran
          Campus (CSUCC). This notice explains what personal information Campus Market collects, why, who can see it,
          and what you can do about it. Creating an account means you have read this notice and agree to it.
        </p>

        <nav className="pn-toc" aria-label="On this page">
          {SECTIONS.map((section) => <a key={section.id} href={`#${section.id}`}>{section.title}</a>)}
        </nav>

        <section id="collect" aria-labelledby="collect-title">
          <h2 id="collect-title">What we collect</h2>
          <dl className="pn-list">
            <dt>Your account</dt>
            <dd>Full name, email address, and whether you buy or sell. Your password and security-question answers are stored only in a scrambled (hashed) form that nobody can read back.</dd>
            <dt>Campus verification</dt>
            <dd>For CSUCC accounts: your student or employee ID number, whether you are a student, faculty member or employee, and your college, program or office. Buyers who sign up with a personal email are given an automatic buyer ID instead.</dd>
            <dt>Your profile (optional)</dt>
            <dd>Profile photo, phone number, delivery address, and your notification settings.</dd>
            <dt>If you sell</dt>
            <dd>Your stall's name, location, contact number, logo and products (with photos and prices); applications for event stalls (business details and contact information); and Premium requests (including any payment reference you enter).</dd>
            <dt>Orders and sales</dt>
            <dd>What was ordered or sold, prices, pickup or delivery, the delivery address and phone number given for an order, order notes, pickup codes, cancellations, and receipts from a seller's point of sale.</dd>
            <dt>Messages and reviews</dt>
            <dd>Messages between buyers and sellers, and the ratings and reviews you post.</dd>
            <dt>Shopping activity</dt>
            <dd>Products you view, add to your cart, save as favorites or buy. This is used to suggest products you may like.</dd>
            <dt>Sign-in records</dt>
            <dd>When you sign in and out, your IP address, and your browser and device type. Failed password attempts are counted to lock out guessing.</dd>
          </dl>
        </section>

        <section id="why" aria-labelledby="why-title">
          <h2 id="why-title">Why we use it</h2>
          <ul>
            <li>To confirm that you belong to the CSUCC community before you can buy or sell.</li>
            <li>To run your account, orders, deliveries, messages, events and the seller tools you use.</li>
            <li>To send you sign-up and account codes by email, and notifications about your orders.</li>
            <li>To recommend products and show sellers how their stall is doing.</li>
            <li>To keep accounts safe: stopping password guessing, keeping sign-in records, and investigating misuse.</li>
          </ul>
          <p>We use your information with your consent and to provide the service you asked for. We do not sell it, and we do not use it for advertising outside Campus Market.</p>
        </section>

        <section id="who" aria-labelledby="who-title">
          <h2 id="who-title">Who can see it</h2>
          <ul>
            <li><strong>Other members</strong> see your name and profile photo in messages and reviews. A seller sees the name, phone number and delivery address you give for an order with them. Buyers see a stall's public details.</li>
            <li><strong>Campus Market administrators</strong> see account details, including campus ID numbers, to approve accounts and stalls, handle problems and keep the marketplace safe. Your ID number is not shown to other members.</li>
            <li><strong>Service providers</strong> that run parts of Campus Market for us:
              Vercel (hosts the website and server), Supabase (stores the database and product photos),
              Google (delivers our emails through Gmail and provides the website's fonts), and Esri and OpenStreetMap
              (provide map images for event stall maps; your browser downloads them, so they see your IP address).
            </li>
            <li><strong>Authorities</strong>, only when the law requires it.</li>
          </ul>
        </section>

        <section id="where" aria-labelledby="where-title">
          <h2 id="where-title">Where it is kept, and for how long</h2>
          <p>Campus Market is hosted outside the Philippines: its server runs in Singapore, and its database and photos are stored by Supabase. Your information is kept while your account is active.
            When an account is removed it can no longer sign in. Records of orders, sales and sign-ins can be kept after that,
            because the other buyer or seller and the school may still need them, for as long as CSUCC's records policy allows.</p>
        </section>

        <section id="protect" aria-labelledby="protect-title">
          <h2 id="protect-title">How we protect it</h2>
          <ul>
            <li>All connections to Campus Market are encrypted (HTTPS).</li>
            <li>Passwords and security answers are hashed; nobody, including administrators, can see them.</li>
            <li>Administrators only get the access their role needs, and their actions are logged.</li>
            <li>Accounts are locked for a while after repeated wrong passwords.</li>
          </ul>
        </section>

        <section id="rights" aria-labelledby="rights-title">
          <h2 id="rights-title">Your rights</h2>
          <p>Under the Data Privacy Act of 2012 you have the right to:</p>
          <ul className="pn-rights">
            <li>be informed about how your information is used;</li>
            <li>get a copy of the information we hold about you;</li>
            <li>have wrong or outdated information corrected;</li>
            <li>object to its use, or withdraw your consent;</li>
            <li>have it deleted or blocked when it is no longer needed or was used unlawfully;</li>
            <li>receive your information in a format you can take elsewhere;</li>
            <li>be compensated for damage caused by its misuse; and</li>
            <li>file a complaint with the <a href="https://privacy.gov.ph" target="_blank" rel="noreferrer">National Privacy Commission</a>.</li>
          </ul>
          <p>
            You can update most details yourself on your Profile or Settings page. For a copy of your information,
            corrections you can't make yourself, or to close your account, contact{" "}
            {CONTACT ? <a href={CONTACT.includes("@") ? `mailto:${CONTACT}` : CONTACT}>{CONTACT}</a> : "the Campus Market administrators at CSUCC"}.
            Withdrawing consent means we close your account, since Campus Market can't work without this information.
          </p>
        </section>

        <section id="changes" aria-labelledby="changes-title">
          <h2 id="changes-title">Changes to this notice</h2>
          <p>If we change how we use your information, we will update this page and ask you to read and accept it again the next time you open Campus Market.</p>
        </section>

        {needsConsent ? <AcceptPanel /> : !user && (
          <p className="pn-cta">Ready to join? <Link to="/register">Create an account</Link></p>
        )}
      </main>
      <Footer />
    </div>
  );
}

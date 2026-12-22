// Small drawn pictures of the Gmail screens a user meets during email import setup.
// They are simplified illustrations, not screenshots, and highlight what to click.

function Frame({ caption, children }: { caption: string; children: React.ReactNode }) {
  return (
    <figure className="gpic">
      <div className="gpic-screen" aria-hidden>
        {children}
      </div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

/** Settings → Forwarding and POP/IMAP, with the button to click and the radio to leave alone. */
export function ForwardingSettings() {
  return (
    <Frame caption="In Gmail: Settings → Forwarding and POP/IMAP">
      <div className="gpic-tabs">
        <span>General</span>
        <span>Labels</span>
        <span>Filters</span>
        <span className="on">Forwarding and POP/IMAP</span>
      </div>
      <div className="gpic-row">
        <b>Forwarding:</b>
        <div className="gpic-col">
          <span className="gpic-button gpic-click">Add a forwarding address</span>
          <span className="gpic-radio gpic-good">◉ Disable forwarding ← keep this selected</span>
          <span className="gpic-radio gpic-bad">○ Forward a copy of incoming mail ✕ never</span>
        </div>
      </div>
    </Frame>
  );
}

/** After adding the address: the yellow row with the Verify box under Forwarding. */
export function VerifyBox({ address, code }: { address: string; code: string }) {
  return (
    <Frame caption="Same Gmail page: paste the code in this box, then click Verify">
      <div className="gpic-row">
        <b>Forwarding:</b>
        <div className="gpic-col">
          <span className="gpic-text">Verify {address || "lb-…@loopbackjobs.com"}</span>
          <div className="gpic-actions">
            <span className="gpic-input gpic-click">{code || "confirmation code"}</span>
            <span className="gpic-button gpic-click">Verify</span>
          </div>
        </div>
      </div>
    </Frame>
  );
}

/** The small window that asks for the forwarding address. */
export function AddressPopup({ address }: { address: string }) {
  return (
    <Frame caption="The small window that opens: paste, then Next, then Proceed">
      <p className="gpic-text">Please enter a new forwarding email address:</p>
      <span className="gpic-input">{address || "lb-…@loopbackjobs.com"}</span>
      <div className="gpic-actions">
        <span className="gpic-button">Cancel</span>
        <span className="gpic-button gpic-primary gpic-click">Next</span>
      </div>
    </Frame>
  );
}

/** Gmail's search bar with the "Show search options" icon highlighted. */
export function SearchBar() {
  return (
    <Frame caption="Gmail opens with the search typed in. Click the icon at the right end.">
      <div className="gpic-search">
        <span className="gpic-search-text">🔍 {"{from:(myworkday.com OR …"}</span>
        <span className="gpic-icon gpic-click" title="Show search options">
          ⚟
        </span>
      </div>
    </Frame>
  );
}

/** The search options panel and the filter actions screen. */
export function CreateFilter({ address }: { address: string }) {
  return (
    <Frame caption="Click Create filter, tick Forward it to, choose your address, Create filter">
      <div className="gpic-panel">
        <div className="gpic-actions">
          <span className="gpic-button">Search</span>
          <span className="gpic-link gpic-click">Create filter</span>
        </div>
      </div>
      <div className="gpic-panel">
        <span className="gpic-check">☐ Skip the Inbox (Archive it)</span>
        <span className="gpic-check gpic-click">
          ☑ Forward it to: <span className="gpic-input">{address || "lb-…@loopbackjobs.com"}</span>
        </span>
        <div className="gpic-actions">
          <span className="gpic-button gpic-primary gpic-click">Create filter</span>
        </div>
      </div>
    </Frame>
  );
}

/** Gmail's list toolbar: the select-all box, the three dots and Forward as attachment. */
export function SelectAll() {
  return (
    <Frame caption="Tick the box at the top left, then ⋮ → Forward as attachment">
      <div className="gpic-actions gpic-toolbar">
        <span className="gpic-check gpic-click">☑ ▾</span>
        <span>🗄</span>
        <span>🗑</span>
        <span>✉</span>
        <span className="gpic-icon gpic-click">⋮</span>
      </div>
      <div className="gpic-menu">
        <span>Mark as unread</span>
        <span>Add star</span>
        <span className="gpic-click">Forward as attachment</span>
        <span>Mute</span>
      </div>
    </Frame>
  );
}

import { GMAIL_FILTER } from "./email-import";

/**
 * First line of every email the Loopback script sends. The Worker uses it to tell
 * the user that automatic forwarding works. It carries nothing about the user.
 */
export const SCRIPT_MARK = "[Sent by your Loopback script]";

/**
 * A Google Apps Script the user pastes into their own Google account (script.new).
 * Every 15 minutes it looks for new job emails and sends a copy to their private
 * Loopback address. It needs no Gmail forwarding settings, so it works when Gmail's
 * forwarding screens are stuck. It runs only in the user's account; Loopback never
 * gets access to their mailbox.
 */
export function gmailScript(address: string): string {
  const query = `${GMAIL_FILTER} -to:${address}`;
  return `// Loopback: every 15 minutes, sends new job emails to your private Loopback address.
// It runs only in your Google account. Loopback never gets access to your mailbox.
// To stop it: open this project, click the clock icon (Triggers) and delete the trigger.
var LOOPBACK = ${JSON.stringify(address)};
var QUERY = ${JSON.stringify(query)};
var MARK = ${JSON.stringify(SCRIPT_MARK)};

// Run this once: it starts the 15-minute timer.
function setup() {
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    ScriptApp.deleteTrigger(trigger);
  });
  ScriptApp.newTrigger("sendJobEmails").timeBased().everyMinutes(15).create();
  // Start from one day back, so today's job emails come in straight away.
  var props = PropertiesService.getUserProperties();
  if (!props.getProperty("since")) props.setProperty("since", String(Date.now() - 86400000));
  sendJobEmails();
}

function sendJobEmails() {
  var props = PropertiesService.getUserProperties();
  var since = Number(props.getProperty("since") || Date.now() - 86400000);
  var started = Date.now();
  var threads = GmailApp.search(QUERY + " after:" + Math.floor(since / 1000), 0, 50);
  threads.forEach(function (thread) {
    thread.getMessages().forEach(function (message) {
      if (message.getDate().getTime() < since || message.isInTrash()) return;
      GmailApp.sendEmail(
        LOOPBACK,
        "Fwd: " + message.getSubject(),
        [
          MARK,
          "",
          "---------- Forwarded message ---------",
          "From: " + message.getFrom(),
          "Date: " + message.getDate().toUTCString(),
          "Subject: " + message.getSubject(),
          "To: " + message.getTo(),
          "",
          message.getPlainBody().slice(0, 20000),
        ].join("\\n"),
      );
    });
  });
  props.setProperty("since", String(started));
}
`;
}

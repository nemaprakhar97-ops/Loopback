/**
 * Loopback for Gmail: a "Send to Loopback" button beside an open email.
 *
 * Privacy: the add-on reads the open email only when the user presses the button
 * (scope gmail.addons.current.message.action), and sends its sender, subject, date
 * and plain text to the user's own Loopback review list. Loopback keeps only the
 * extracted facts. The add-on has no access to any other email.
 */
var LOOPBACK = "https://loopback.nemaprakhar97.workers.dev";
var KEY_PROPERTY = "loopbackKey";

function savedKey_() {
  return PropertiesService.getUserProperties().getProperty(KEY_PROPERTY) || "";
}

function keySection_(intro) {
  return CardService.newCardSection()
    .setHeader("Connect your Loopback account")
    .addWidget(CardService.newTextParagraph().setText(intro))
    .addWidget(
      CardService.newTextInput()
        .setFieldName("key")
        .setTitle("Loopback key")
        .setHint("Starts with lb-. Find it in Loopback → My applications → Email import."),
    )
    .addWidget(
      CardService.newButtonSet()
        .addButton(
          CardService.newTextButton()
            .setText("Save key")
            .setOnClickAction(CardService.newAction().setFunctionName("saveKey")),
        )
        .addButton(
          CardService.newTextButton()
            .setText("Open Loopback")
            .setOpenLink(CardService.newOpenLink().setUrl(LOOPBACK + "/#journal")),
        ),
    );
}

function onHomepage() {
  var card = CardService.newCardBuilder().setHeader(
    CardService.newCardHeader().setTitle("Loopback").setSubtitle("Track every hiring process"),
  );
  if (!savedKey_())
    return card
      .addSection(
        keySection_("Paste your private Loopback key once. Then open any recruitment email."),
      )
      .build();
  return card
    .addSection(
      CardService.newCardSection()
        .addWidget(
          CardService.newTextParagraph().setText(
            "Open an application, interview, rejection or offer email and press <b>Send to Loopback</b>.",
          ),
        )
        .addWidget(
          CardService.newTextButton()
            .setText("Change key")
            .setOnClickAction(CardService.newAction().setFunctionName("forgetKey")),
        ),
    )
    .build();
}

function onGmailMessage(e) {
  var card = CardService.newCardBuilder().setHeader(
    CardService.newCardHeader().setTitle("Loopback"),
  );
  if (!savedKey_())
    return card
      .addSection(keySection_("Connect Loopback once, then send this email with one tap."))
      .build();
  return card
    .addSection(
      CardService.newCardSection()
        .addWidget(
          CardService.newTextParagraph().setText(
            "Add this email to your Loopback tracker. You'll review it in Loopback before anything changes.",
          ),
        )
        .addWidget(
          CardService.newTextButton()
            .setText("Send to Loopback")
            .setTextButtonStyle(CardService.TextButtonStyle.FILLED)
            .setOnClickAction(CardService.newAction().setFunctionName("sendToLoopback")),
        ),
    )
    .build();
}

function notify_(text) {
  return CardService.newActionResponseBuilder()
    .setNotification(CardService.newNotification().setText(text))
    .build();
}

function saveKey(e) {
  var key = String((e.formInput && e.formInput.key) || "")
    .trim()
    .toLowerCase();
  if (!/^lb-[a-z0-9]{8,40}$/.test(key))
    return notify_("That doesn't look like a Loopback key. It starts with lb-.");
  PropertiesService.getUserProperties().setProperty(KEY_PROPERTY, key);
  return CardService.newActionResponseBuilder()
    .setNotification(CardService.newNotification().setText("Connected to Loopback."))
    .setStateChanged(true)
    .build();
}

function forgetKey() {
  PropertiesService.getUserProperties().deleteProperty(KEY_PROPERTY);
  return CardService.newActionResponseBuilder()
    .setNotification(CardService.newNotification().setText("Key removed."))
    .setStateChanged(true)
    .build();
}

function sendToLoopback(e) {
  var key = savedKey_();
  if (!key) return notify_("Connect your Loopback key first.");
  GmailApp.setCurrentMessageAccessToken(e.gmail.accessToken);
  var message = GmailApp.getMessageById(e.gmail.messageId);
  var response = UrlFetchApp.fetch(LOOPBACK + "/api/inbound", {
    method: "post",
    contentType: "application/json",
    muteHttpExceptions: true,
    payload: JSON.stringify({
      key: key,
      from: message.getFrom(),
      subject: message.getSubject(),
      date: message.getDate().toUTCString(),
      text: message.getPlainBody().slice(0, 20000),
    }),
  });
  var body = {};
  try {
    body = JSON.parse(response.getContentText());
  } catch (error) {
    body = {};
  }
  if (response.getResponseCode() >= 400)
    return notify_(body.error || "Loopback could not take this email. Please try again.");
  return notify_(body.message || "Sent to Loopback.");
}

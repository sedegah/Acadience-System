export const COMPARE_ROWS = [
  ["Proxy check-ins", "Anyone signs for a friend", "Link shared in group chats", "Card passed around", "1-device lock + rotating QR"],
  ["Physical presence", "Unverified", "Unverified", "Fixed doorway reader", "Venue GPS geofence"],
  ["Indoor GPS drift", "N/A", "Auto-fails or ignored", "N/A", "Flagged for 1-click review"],
  ["Class time lost", "8–15 min roll call", "2–4 min link issues", "Doorway bottleneck", "0 min - scan while teaching"],
  ["Student app install", "None", "Often required", "Physical ID card", "None - phone camera"],
  ["Audit & exports", "Manual typing", "Raw CSV cleanup", "Proprietary logs", "1-click PDF, 4-tab Excel & CSV"],
] as const;

export const FAQS = [
  [
    "Do students need to install an app?",
    "No. Students point their phone camera at the projected code, sign in once in their mobile browser, and confirm location.",
  ],
  [
    "What happens when lecture-hall walls weaken GPS?",
    "Uncertain GPS accuracy is never silently marked absent. Acadience flags the check-in with its accuracy reading so the lecturer can approve or reject in one click.",
  ],
  [
    "Does Acadience track student location in the background?",
    "Never. Coordinates are checked once at the exact moment a student taps check-in, and nowhere else.",
  ],
  [
    "Can a student screenshot the QR code and send it to an absent friend?",
    "No. Session tokens rotate continuously so forwarded screenshots expire automatically, and each phone hardware profile is bound to one student per session.",
  ],
  [
    "Can one deployment run across multiple departments or universities?",
    "Yes. Acadience is multi-tenant out of the box with isolated institution workspaces, departments, venue geofences, attendance policies, and audit trails.",
  ],
] as const;

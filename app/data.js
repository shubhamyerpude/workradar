// WorkRadar mock data, standing in for Slack, Jira, GitHub and Email feeds.
// Times are relative to "now" (hours ago / hours until due) so the demo always looks current.

window.WR_DATA = {
  manager: { id: "me", name: "Shubham Yerpude", role: "Engineering Manager · Payments", initials: "SY" },

  team: [
    { id: "u1", name: "Priya Sharma",   role: "Backend Engineer",  area: "payments",  initials: "PS" },
    { id: "u2", name: "Rahul Verma",    role: "Frontend Engineer", area: "web",       initials: "RV" },
    { id: "u3", name: "Karthik Iyer",   role: "Backend Engineer",  area: "ledger",    initials: "KI" },
    { id: "u4", name: "Meera Nair",     role: "QA Engineer",       area: "quality",   initials: "MN" },
    { id: "u5", name: "Arjun Mehta",    role: "DevOps / SRE",      area: "infra",     initials: "AM" },
    { id: "u6", name: "Sneha Kulkarni", role: "Mobile Engineer",   area: "mobile",    initials: "SK" },
    { id: "u7", name: "Vikram Rao",     role: "Tech Lead",         area: "payments",  initials: "VR" },
    { id: "u8", name: "Divya Joshi",    role: "Data Engineer",     area: "data",      initials: "DJ" }
  ],

  // severity: P1 | P2 | P3 · reach: 1–5 (how many people/customers affected)
  items: [
    {
      id: "PAY-482", source: "jira", type: "Bug", title: "UPI refunds failing for ~3% of transactions",
      snippet: "Refund webhook returns 504 from gateway; customers not getting money back.",
      reporter: "Support (Kavya)", owner: "u1", severity: "P1", reach: 5, ageH: 6, dueH: 4,
      customer: true, release: false, mentionsMe: true, blocked: null, status: "open",
      tags: ["payments", "incident", "refunds"],
      thread: [
        { who: "Kavya (Support)", agoH: 6, text: "42 tickets since morning, refunds stuck in 'processing'." },
        { who: "Priya Sharma", agoH: 4, text: "Gateway times out after 30s on refund calls. Adding retries as a stopgap." },
        { who: "Kavya (Support)", agoH: 1, text: "@Shubham can we get an ETA for customers? Ticket count now 67." }
      ]
    },
    {
      id: "MAIL-31", source: "email", type: "Escalation", title: "Escalation: settlement delays for Zestly merchants",
      snippet: "Head of Ops at Zestly says settlements are 2 days late; threatening to pause the integration.",
      reporter: "Neha Kapoor (Zestly)", owner: null, severity: "P1", reach: 4, ageH: 3, dueH: 8,
      customer: true, release: false, mentionsMe: true, blocked: null, status: "open",
      tags: ["merchant", "settlements", "escalation"],
      thread: [
        { who: "Neha Kapoor (Zestly)", agoH: 3, text: "Our settlements for Dec 15–16 haven't arrived. We need an answer by end of day." },
        { who: "Sales (Aditya)", agoH: 2, text: "Looping in Shubham. This is our 3rd-largest merchant." }
      ]
    },
    {
      id: "PAY-490", source: "jira", type: "Bug", title: "Release 4.2 regression: checkout button unresponsive on Android 14",
      snippet: "Tap on 'Pay now' does nothing on Android 14 devices in RC2 build.",
      reporter: "Meera Nair", owner: "u6", severity: "P1", reach: 4, ageH: 10, dueH: 20,
      customer: true, release: true, mentionsMe: false, blocked: null, status: "open",
      tags: ["release-4.2", "android", "checkout"],
      thread: [
        { who: "Meera Nair", agoH: 10, text: "Reproducible on Pixel 7 / Android 14. Works on 13." },
        { who: "Sneha Kulkarni", agoH: 5, text: "Looks like a new touch-target change in the WebView. Investigating." }
      ]
    },
    {
      id: "SLK-118", source: "slack", type: "Blocker", title: "Karthik blocked: ledger migration needs DB write access",
      snippet: "Can't run the ledger schema migration on staging without write access; request open for a day.",
      reporter: "Karthik Iyer", owner: "u3", severity: "P2", reach: 3, ageH: 26, dueH: 30,
      customer: false, release: true, mentionsMe: true,
      blocked: { by: "Arjun Mehta (DevOps): DB access request", sinceH: 26 }, status: "open",
      tags: ["ledger", "release-4.2", "access"],
      thread: [
        { who: "Karthik Iyer", agoH: 26, text: "Raised ACCESS-77 for staging DB write access, need it for the 4.2 migration." },
        { who: "Karthik Iyer", agoH: 3, text: "Still blocked. @Shubham can you help nudge?" }
      ]
    },
    {
      id: "PR-1287", source: "github", type: "Pull request", title: "Add idempotency keys to refund API",
      snippet: "Prevents duplicate refunds on retries. Waiting for review for 2+ days.",
      reporter: "Priya Sharma", owner: "u1", severity: "P2", reach: 4, ageH: 52, dueH: null,
      customer: true, release: true, mentionsMe: false, blocked: { by: "a code reviewer (none assigned)", sinceH: 52 }, status: "open",
      tags: ["payments", "refunds", "review"],
      thread: [
        { who: "Priya Sharma", agoH: 52, text: "Opened PR, needs a backend reviewer. Required before we turn on refund retries." },
        { who: "github-actions", agoH: 51, text: "All checks passed." }
      ]
    },
    {
      id: "SLK-121", source: "slack", type: "Decision", title: "Release 4.2 ship decision at 5 PM today",
      snippet: "Vikram needs your call on shipping 4.2 with the Android checkout bug open.",
      reporter: "Vikram Rao", owner: "u7", severity: "P2", reach: 4, ageH: 4, dueH: 7,
      customer: false, release: true, mentionsMe: true, blocked: null, status: "open",
      tags: ["release-4.2", "decision"],
      thread: [
        { who: "Vikram Rao", agoH: 4, text: "Ship decision at 5. Open risks: PAY-490 (Android checkout), ledger migration not yet run. @Shubham need your call." }
      ]
    },
    {
      id: "SLK-124", source: "slack", type: "Blocker", title: "Sneha blocked: Play Store rejected 4.2 build (privacy declaration)",
      snippet: "Google rejected the build; Legal must confirm the data-safety form before resubmitting.",
      reporter: "Sneha Kulkarni", owner: "u6", severity: "P2", reach: 3, ageH: 5, dueH: 24,
      customer: false, release: true, mentionsMe: false,
      blocked: { by: "Legal: data-safety form sign-off", sinceH: 5 }, status: "open",
      tags: ["release-4.2", "mobile", "play-store"],
      thread: [
        { who: "Sneha Kulkarni", agoH: 5, text: "Play Store rejected v4.2: missing data-safety declaration for payment info. Waiting on Legal." }
      ]
    },
    {
      id: "SLK-109", source: "slack", type: "Blocker", title: "Rahul blocked: final designs for payment-status screen",
      snippet: "Frontend work paused waiting for updated Figma from design.",
      reporter: "Rahul Verma", owner: "u2", severity: "P3", reach: 2, ageH: 30, dueH: 72,
      customer: false, release: false, mentionsMe: false,
      blocked: { by: "Design (Isha): final Figma", sinceH: 30 }, status: "open",
      tags: ["web", "design"],
      thread: [
        { who: "Rahul Verma", agoH: 30, text: "Waiting on final payment-status designs from Isha before I continue." }
      ]
    },
    {
      id: "PAY-475", source: "jira", type: "Bug", title: "Reconciliation report off by ₹12,400 for Dec 16",
      snippet: "Finance flagged a mismatch between gateway settlement file and ledger totals.",
      reporter: "Finance (Rohit)", owner: "u8", severity: "P2", reach: 2, ageH: 40, dueH: 20,
      customer: false, release: false, mentionsMe: true, blocked: null, status: "open",
      tags: ["data", "finance", "reconciliation"],
      thread: [
        { who: "Finance (Rohit)", agoH: 40, text: "Dec 16 recon short by ₹12,400. Need explanation before month-end close." },
        { who: "Divya Joshi", agoH: 12, text: "Likely 3 refunds counted twice. Validating." }
      ]
    },
    {
      id: "MAIL-28", source: "email", type: "Request", title: "Security: rotate payment gateway API keys by Dec 20",
      snippet: "Security team mandates key rotation after the vendor's advisory.",
      reporter: "Security (Farhan)", owner: null, severity: "P2", reach: 3, ageH: 18, dueH: 40,
      customer: false, release: false, mentionsMe: true, blocked: null, status: "open",
      tags: ["security", "infra"],
      thread: [
        { who: "Security (Farhan)", agoH: 18, text: "Please rotate gateway keys in all environments by Dec 20 and confirm." }
      ]
    },
    {
      id: "GH-1279", source: "github", type: "Security alert", title: "Dependabot: high-severity vulnerability in jsonwebtoken",
      snippet: "Upgrade jsonwebtoken to 9.0.2 in payments-api.",
      reporter: "Dependabot", owner: "u5", severity: "P2", reach: 2, ageH: 30, dueH: 48,
      customer: false, release: false, mentionsMe: false, blocked: null, status: "open",
      tags: ["security", "dependencies"],
      thread: [{ who: "Dependabot", agoH: 30, text: "jsonwebtoken < 9.0.0: signature validation bypass. Fix available." }]
    },
    {
      id: "PAY-468", source: "jira", type: "Task", title: "Flaky test: refund-webhook integration suite",
      snippet: "Suite fails ~1 in 5 runs; blocking reliable CI signal.",
      reporter: "Meera Nair", owner: "u4", severity: "P3", reach: 2, ageH: 72, dueH: null,
      customer: false, release: false, mentionsMe: false,
      blocked: { by: "Staging environment down", sinceH: 20 }, status: "open",
      tags: ["quality", "ci"],
      thread: [
        { who: "Meera Nair", agoH: 72, text: "Refund webhook suite flaky, timing issue suspected." },
        { who: "Meera Nair", agoH: 20, text: "Can't debug further, staging is down." }
      ]
    },
    {
      id: "PR-1296", source: "github", type: "Pull request", title: "Ledger: batch writes for settlement job",
      snippet: "Karthik requested your review. It cuts settlement job time from 40 to 9 minutes.",
      reporter: "Karthik Iyer", owner: "u3", severity: "P3", reach: 3, ageH: 8, dueH: null,
      customer: false, release: false, mentionsMe: true, blocked: null, status: "open",
      tags: ["ledger", "performance", "review"],
      thread: [{ who: "Karthik Iyer", agoH: 8, text: "@Shubham requesting your review on the batching approach." }]
    },
    {
      id: "SLK-130", source: "slack", type: "Incident", title: "p95 latency spike on /payments/status",
      snippet: "p95 went from 180ms to 1.4s for 20 minutes; auto-recovered, cause unknown.",
      reporter: "PagerDuty bot", owner: "u5", severity: "P2", reach: 3, ageH: 2, dueH: null,
      customer: true, release: false, mentionsMe: false, blocked: null, status: "open",
      tags: ["incident", "infra", "latency"],
      thread: [
        { who: "PagerDuty bot", agoH: 2, text: "ALERT p95 latency > 1s on /payments/status" },
        { who: "Arjun Mehta", agoH: 1.5, text: "Recovered on its own. Looking at DB connection pool metrics." }
      ]
    },
    {
      id: "MAIL-35", source: "email", type: "Request", title: "Interview feedback pending: Senior Backend candidate",
      snippet: "Recruiting needs your feedback to make an offer decision.",
      reporter: "Recruiting (Pooja)", owner: "me", severity: "P3", reach: 1, ageH: 28, dueH: 6,
      customer: false, release: false, mentionsMe: true, blocked: null, status: "open",
      tags: ["hiring"],
      thread: [{ who: "Recruiting (Pooja)", agoH: 28, text: "Could you submit feedback for Aman's interview by today?" }]
    },
    {
      id: "PAY-501", source: "jira", type: "Story", title: "Add retry for UPI collect timeouts",
      snippet: "Retry collect requests once on gateway timeout.",
      reporter: "Vikram Rao", owner: "u1", severity: "P3", reach: 2, ageH: 12, dueH: 120,
      customer: false, release: false, mentionsMe: false, blocked: null, status: "open",
      tags: ["payments"],
      thread: [{ who: "Vikram Rao", agoH: 12, text: "Follow-up from PAY-482: let's make collect retries standard." }]
    },
    {
      id: "MAIL-22", source: "email", type: "Request", title: "Q1 roadmap review: slides needed by Monday",
      snippet: "Product wants the payments team's Q1 plan in the review deck.",
      reporter: "Rohan (Product)", owner: "me", severity: "P3", reach: 1, ageH: 20, dueH: 96,
      customer: false, release: false, mentionsMe: true, blocked: null, status: "open",
      tags: ["planning"],
      thread: [{ who: "Rohan (Product)", agoH: 20, text: "Need 2 slides on Q1 payments goals for Monday's review." }]
    },
    {
      id: "GH-1291", source: "github", type: "Pull request", title: "Upgrade Node 18 → 20 in CI",
      snippet: "Housekeeping upgrade; all checks green.",
      reporter: "Arjun Mehta", owner: "u5", severity: "P3", reach: 1, ageH: 20, dueH: null,
      customer: false, release: false, mentionsMe: false, blocked: null, status: "open",
      tags: ["ci", "maintenance"],
      thread: [{ who: "Arjun Mehta", agoH: 20, text: "Bumping CI images to Node 20 LTS." }]
    },

    // Already done today, used by "What happened today" and the Done stat
    {
      id: "PR-1284", source: "github", type: "Pull request", title: "Fix currency rounding in invoices",
      snippet: "Merged by Rahul.", reporter: "Rahul Verma", owner: "u2", severity: "P3", reach: 2, ageH: 30, dueH: null,
      customer: true, release: false, mentionsMe: false, blocked: null, status: "done", doneAgoH: 3,
      tags: ["invoices"], thread: [{ who: "Rahul Verma", agoH: 3, text: "Merged." }]
    },
    {
      id: "PAY-455", source: "jira", type: "Task", title: "Give Divya access to the data pipeline",
      snippet: "Closed by Arjun.", reporter: "Divya Joshi", owner: "u5", severity: "P3", reach: 1, ageH: 50, dueH: null,
      customer: false, release: false, mentionsMe: false, blocked: null, status: "done", doneAgoH: 5,
      tags: ["access"], thread: [{ who: "Arjun Mehta", agoH: 5, text: "Access granted, closing." }]
    },
    {
      id: "INC-212", source: "slack", type: "Incident", title: "Card payments degraded (bank partner outage)",
      snippet: "Resolved after partner bank recovered.", reporter: "PagerDuty bot", owner: "u5", severity: "P1", reach: 5, ageH: 9, dueH: null,
      customer: true, release: false, mentionsMe: false, blocked: null, status: "done", doneAgoH: 7,
      tags: ["incident"], thread: [{ who: "Arjun Mehta", agoH: 7, text: "Partner bank recovered, success rate back to 99.2%. Resolved." }]
    }
  ],

  // Other events for the "What happened today" timeline
  events: [
    { agoH: 1.5, source: "slack",  text: "Latency spike on /payments/status auto-recovered" },
    { agoH: 2.5, source: "github", text: "RC2 build for release 4.2 published" },
    { agoH: 4,   source: "jira",   text: "4 new tickets created, 2 moved to In Review" },
    { agoH: 8,   source: "email",  text: "Zestly asked for a settlement report (2 follow-ups)" }
  ]
};

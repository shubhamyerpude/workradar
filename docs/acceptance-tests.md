# WorkRadar: acceptance tests

**How to run:** open https://workradar-teal.vercel.app (or `app/index.html`) in Chrome. Before starting, open the account menu (your name, bottom left) and click **Reset demo data** under Demo tools so every test starts from the same mock data.
**Result key:** ✅ pass · ❌ fail · ⬜ not run yet

**Last full check: 19 Dec 2026, about 2:40 PM, on the live app in Chrome.** 133 of 142 automated checks passed. The 9 failures came from 5 causes, listed in section 10; all were fixed, and 60 of 60 follow-up checks passed on the live app. The full 142 were not repeated. The final dashboard layout passed 156 checks on a test copy before it went live at 2:53 PM.

**Not covered in that check:** L5 (reduce motion) and L6 (keyboard only) have never been run. A4 (copying the brief) and X12 (message stays for 10 seconds) passed in an earlier run and were not repeated.

**Known limit:** the "due today" figure opens all 18 open items, not only the 7 due today.

Each test says what to do and what you should see. Numbers come from the mock data in `app/data.js`.

## 1. Dashboard: "what needs me today, in under 2 minutes"
| ID | Do this | You should see | Result |
|---|---|---|---|
| D1 | Open the app | A short loading placeholder, then a front page with today's date, "Shubham's edition" and the title "The WorkRadar Brief" | ✅ |
| D2 | Read the line of figures under the title | **5** need you · **5** people blocked · **7** due today · **3** done today | ✅ |
| D3 | Look at "Top priorities" | 5 items, highest score first, starting with "UPI refunds failing…" (92) | ✅ |
| D4 | Look at "Who is blocked" | 5 people, longest wait first (Priya, 2d), each with who they're waiting on and a Nudge button | ✅ |
| D5 | Look at "What happened today" | Closed items and events with clock times and the source tool, newest first | ✅ |
| D6 | Click a figure | Opens the Priority Feed (people blocked → Blocked, done today → Done) | ✅ |
| D7 | Check the left menu | Priority Feed shows **5** in an amber badge | ✅ |

## 2. AI-generated summary
| ID | Do this | You should see | Result |
|---|---|---|---|
| A1 | Read the lead headline | "5 things need you today." then "5 people are blocked, and release 4.2 is at risk." | ✅ |
| A2 | Read the points under it | Top 3 urgent items with reasons, the longest-blocked person, release 4.2 risk with the ship decision deadline, and what closed today | ✅ |
| A3 | Read the line above the headline | "Written by WorkRadar at [time] from 21 items: 6 from Slack, 6 from Jira, 5 from GitHub, 4 from Email." | ✅ |
| A4 | Click "Copy as stakeholder update", paste into Notepad | A plain-text version of the brief, and a "Brief copied" message | ✅ |
| A5 | Mark one top item as Done, then look at the brief | "1 of 5 handled" under the brief; the headline becomes "4 things need you today." | ✅ |

## 3. Priority Feed
| ID | Do this | You should see | Result |
|---|---|---|---|
| F1 | Open Priority Feed | Figure cards (Open 18, Due today 7, Blocked 5, Unassigned 2), the "Where the risk is" chart, then a list of 18 open items, highest score first (92 down to 11); each row shows score with a bar, priority, source, ID, owner, status and age | ✅ |
| F2 | Score colours | One teal scale, darkest for Critical (70+), then High (45 to 69), Medium (25 to 44), lightest for Low; the level is also written as a word with a signal icon | ✅ |
| F3 | Source → Slack | Only Slack items (5) | ✅ |
| F4 | Click the Critical bar in "Where the risk is" | Only items scoring 70+ (5); click again to clear | ✅ |
| F5 | Tab Blocked | Only blocked items (5), each with an amber "Blocked" status | ✅ |
| F6 | Source → Slack plus the Low bar | "No items match these filters." with a Clear filters button that works | ✅ |
| F7 | Pick a filter, then reload the page | The same filters are still applied (they are kept in the address) | ✅ |

## 4. Item Detail page
| ID | Do this | You should see | Result |
|---|---|---|---|
| I1 | Open "Karthik blocked: ledger migration…" | Detail page with title, source, flags and tags, and a score box: **69 / 100**, High, with a marker on a 0 to 100 scale split into Low, Medium, High and Critical | ✅ |
| I2 | Read the summary | Plain-English summary of who raised it, what's wrong, the latest update and who owns it | ✅ |
| I3 | Read "Why it ranks here" | A table of signals with points (P2 severity +18, Someone blocked 26h +14 …) that add up to the score 69 | ✅ |
| I4 | Read "What to do next" | "Unblock it: nudge Arjun Mehta (DevOps)…" with a Send nudge button that works | ✅ |
| I5 | Look at Details | Owner, status, blocked by, severity, due, raised, impact; Done, Snooze, Assign and "Open in Slack" | ✅ |
| I6 | Look at Activity | The message thread with names and times | ✅ |
| I7 | Go to an item that doesn't exist (`#/item/NOPE-1`) | "We couldn't find that item." with a Back to the feed button | ✅ |

## 5. Search
| ID | Do this | You should see | Result |
|---|---|---|---|
| S1 | Press **/** anywhere | The search box gets focus | ✅ |
| S2 | Type "karthik" | Results update as you type: Karthik under People (2 open, 1 blocked) plus his work items, matches highlighted | ✅ |
| S3 | Search "PAY-482" | The UPI refunds item | ✅ |
| S4 | Search "blocked" | All 5 blocked items | ✅ |
| S5 | Search "zzz" | "No results for “zzz”." with suggested searches you can click | ✅ |
| S6 | Open Search with an empty box | "Try searching for" suggestions | ✅ |
| S7 | Click a person | Searches for that person's name | ✅ |

## 6. Actions: Assign, Mark Done, Snooze
| ID | Do this | You should see | Result |
|---|---|---|---|
| X1 | In the feed, click Done on a row | The row fades out, the item leaves Open, a message says "Marked … as done" with Undo, and the timeline shows "You marked done…" | ✅ |
| X2 | Click Undo | The item is back exactly as before; the timeline entry is gone | ✅ |
| X3 | Show → Done, click Reopen on that item | The item returns to Open | ✅ |
| X4 | Click Assign on "Escalation: settlement delays for Zestly" (unassigned) | A pop-up listing the team with roles and open-item counts; one person marked "Suggested" | ✅ |
| X5 | Pick a person | Owner changes; message "Assigned to …" with Undo | ✅ |
| X6 | Click Snooze on an item due within 24 hours | Options In 1 hour, Tomorrow morning (9:00 AM), Next week (Monday 9:00 AM) with exact times, plus a "Heads up" due-soon warning | ✅ |
| X7 | Pick "Tomorrow morning" | The item leaves Open and appears under Snoozed with "Snoozed until …"; the amber count drops if it was critical | ✅ |
| X8 | Under Snoozed, click Wake up | The item returns to Open | ✅ |
| X9 | Make some changes, then reload | Changes are still there (saved in the browser) | ✅ |
| X10 | Press Esc or click outside a pop-up | It closes without changing anything, and focus goes back to the button that opened it | ✅ |
| X11 | Click Nudge in "Who is blocked" | Message "Nudge sent to … (demo)"; the timeline shows it | ✅ |
| X12 | Wait 10 seconds after an action with Undo | The message stays until you click Undo or Dismiss (it doesn't vanish while you might still need it) | ✅ |

## 7. Empty and error states
| ID | Do this | You should see | Result |
|---|---|---|---|
| E1 | Mark every open item Done | Feed: "Nothing needs you right now."; the dashboard says the same, and the brief headline says nothing needs you | ✅ |
| E2 | Account menu → Demo tools → Simulate data error | "Couldn't load your work feed." with which tools failed, and a Try again button, on every page | ✅ |
| E3 | Click Try again | Loading placeholder, then the page comes back with nothing lost | ✅ |
| E4 | Account menu → Demo tools → Reset demo data | All your changes are cleared; numbers match D2 again | ✅ |

## 8. Accessibility and layout
| ID | Do this | You should see | Result |
|---|---|---|---|
| L1 | Make the window phone-sized (under 760px) | Search moves to the top; the left menu becomes a bottom bar of icons (6 pages, night mode, account); one column | ✅ |
| L2 | Press Tab once on a fresh page | A "Skip to content" link appears; Enter moves focus to the page content | ✅ |
| L3 | Open a pop-up and press Tab repeatedly | Focus stays inside the pop-up; the page behind can't be reached | ✅ |
| L4 | Use a screen reader (or check the code) for messages | Messages are announced politely through one live region | ✅ |
| L5 | Turn on "reduce motion" in Windows settings | Nothing slides or scales; only gentle fades remain | ⬜ |
| L6 | Use only the keyboard for a full flow (Tab, Enter, Esc) | Every link, filter, action and pop-up works, with a blue focus outline showing where you are | ⬜ |
| L7 | Watch the browser console during all tests | No errors | ✅ |

## 9. Added in the teal redesign (19 Dec)
| ID | Do this | You should see | Result |
|---|---|---|---|
| N1 | Look at the left menu | Logo, Dashboard, Priority Feed, Team, Activity, Item details, System messages; sun and moon switch and your account at the bottom | ✅ |
| N2 | Click Item details | Opens today's top item (PAY-482) and highlights Item details | ✅ |
| N3 | Click System messages | 5 examples: All clear, No search results, No items match the filters, Data error, Loading | ✅ |
| N4 | Turn on Night mode, reload | The knob slides from the sun to the moon and dark colours stay after reload; click again for day mode. The switch also shows in the collapsed menu and on phones | ✅ |
| N5 | Priority Feed → Owner filter → tick Shubham and Priya | 5 rows; "Filtered by Owner: Shubham, Priya"; the filter is kept in the address | ✅ |
| N6 | Type "refund" in "Filter by title or ID" | Only rows whose title or ID contains "refund" | ✅ |
| N7 | Click the search icon beside the bell, or press / | The box opens with the cursor in it; Esc closes it. On phones the box is always open | ✅ |
| N8 | Click the bell | Notifications panel (6); "Mark all as read" removes the count | ✅ |
| N9 | Click Ask WorkRadar, ask "Who is blocked?" | A short answer listing the 5 blocked people, from the mock data | ✅ |
| N10 | Account menu → Sign out | Sign-in page; "Continue with Slack" signs you back in | ✅ |
| N11 | Click Team | 8 people, 5 blocked, 2 with heavy load, 2 items with no owner; blocked people come first, Priya at the top | ✅ |
| N12 | Team → Nudge, then Assign an item with no owner | Messages confirm both; "No owner" drops to 1 | ✅ |
| N13 | Click Activity, then each tab | All 29, Closed 3, Messages 22, Updates 4, Your actions 0 (fresh data) | ✅ |
| N14 | After N12, open Activity → Your actions | Both actions are listed, newest first | ✅ |

## 10. Added after the live check (19 Dec)
| ID | Do this | You should see | Result |
|---|---|---|---|
| Q1 | Filter the feed, go back to the dashboard, then click a different figure | Only the new filter applies; the old one is gone | ✅ |
| Q2 | Filter the feed, then use Reset demo data | The filters are cleared too | ✅ |
| Q3 | View the app at tablet and small-phone widths | Nothing is cut off and the page does not scroll sideways | ✅ |
| Q4 | Type a wrong page address | The app still opens a usable page | ✅ |
| Q5 | Open the app when its saved data is damaged | The app still opens | ✅ |
| Q6 | Look at the dashboard in day and night mode | Each section is its own bordered card with a divider under its heading | ✅ |
| Q7 | Open an item | A Summary card with the main sentence in bold | ✅ |

# EPIK Operations: project brief for Claude Code

Read this whole file before doing anything. It is the hand-off from the planning session: what the business needs, what is already built, how to run it, how to ship it to Vercel, and what to build next.

The owner is Bhavya Goyal. He wants a production-ready system he can see on localhost and on the live Vercel site. Explain things in plain language, one step at a time. Whenever something needs a website click (Supabase, Vercel, Slack, GitHub), say exactly where to click and what to paste.

---

## 1. The business

EPIK (VIVAVILLA RETAIL PVT LTD) is a consumer-durables retailer in Bengaluru: robot vacuums (Dreame, Ecovacs, Narwal), phones (Apple, Samsung), TVs, kitchen and large appliances.

- Salespeople sell from hubs: Hebbal, HQ, HSR HQ, Jayanagar, Kengeri, Mahadevpura. Old sheets also mention Hosa Road and Gurgaon.
- There is one central warehouse. "Hub" on an order means the seller's hub, not where the stock is.
- The team is not technical. They tap buttons and pick from lists, and they do not type commands. Keep all wording short and plain.
- Slack workspace: Epik HQ. Sales channel: `#epik_cd-payment-updates`. Bot: SalesMasterbase.
- Live site: https://salesmasterbase.vercel.app (Vercel). Database: Supabase. Code: https://github.com/goyalepik/salesmasterbase
- Every order also gets a Shopify order number (`#PIK3918`). Today someone types it into Shopify by hand. The goal is to create it automatically later (section 9).

## 2. The flow this system runs

Every order moves through these steps:

```
Sale → RevOps → Inventory → Logistics → Installation
```

1. **Sale.** The seller taps the pinned **New sale** button in Slack, or uses New order on the website. Required fields: customer, phone (10 digits), product picked from the SKU list (up to 3 products), offered price, hub, POC and the other existing fields.
2. **RevOps** checks the payment against the bank. They enter the amount, mode and UTR, then **send to inventory**. They can also **clear without payment** with a reason, for example approved finance or a trusted repeat customer.
3. **Inventory.** One person decides each product line:
   - **Reserve from stock**: books a unit so nobody else can take it.
   - **Hold on PO**: wait for a purchase order already on its way. It is reserved automatically when the goods arrive.
   - **Procure for this customer**: buy it from a vendor (for example Devi International, Croma, Vijay Sales), with vendor, cost and ETA. Reserved automatically when received.
   - **Brand ships direct**: the brand delivers to the customer. Sheet code `BRAND_DEL_CX`.
   - **Reject** with a reason: goes back to the seller (stage On hold).
4. **Logistics.** Out for delivery (driver name, serial number per unit), then Delivered (cash collected on delivery). The driver has no login; the hub or logistics person taps the buttons.
5. **Installation.** Created automatically for robot vacuums, or when the Installation add-on was chosen. Due the day after delivery.

**Cancel** works at any step before out-for-delivery and frees reserved stock.

Order stages (stored): `awaiting_payment`, `awaiting_inventory`, `awaiting_stock`, `ready_to_dispatch`, `out_for_delivery`, `delivered`, `on_hold`, `cancelled`. They map to the sheet codes the team already knows: CONFIRMED, EPIK_OFD, EPIK_DELIVERED, EPIK_CANCELLED.

### Rules already decided (do not change without asking Bhavya)

- **Offered price** is the deal price. It is **not** money collected. "Paid" counts payments approved in the app (Sales/RevOps), cash recorded on delivery, and (decided 15 Nov 2026) money Shopify shows as paid on any order with a #PIK.
- All days and times are **IST**. Money is shown in ₹ and stored in paise.
- "Last 5 days" (POC page, incentive) means today plus the previous 4 IST days.
- The POC typed on the form is the seller for that order. It is not saved as the Slack user's name.
- A reply in a Slack thread is not a second sale.
- A price above ₹10 crore is not a sale (guards against old free-text Slack lines).
- **Stock is a ledger:** on hand = sum of stock movements (opening, inward, dispatch, return…). Nobody types a stock count.
- **The last unit can never go to two orders.** The `ops_reserve_line()` database function enforces this. Do not bypass it.
- **Every change goes through `src/lib/ops/service.ts`.** It checks roles, moves stages and writes the history. Pages and Slack handlers must not write to tables directly.
- **Roles:** while the Team roles list in Settings is empty, everyone can press every button. Once anyone is added, Slack buttons check roles (sales, revops, inventory, procurement, logistics, installation, admin).

## 3. What is already built (in this folder)

| Area | Files |
| --- | --- |
| Data model | `src/lib/ops/types.ts`, `supabase/migrations/0002_operations.sql` (orders, order_lines, payments, stock_movements, reservations, purchase_orders, procurement_requests, installations, order_events (append-only), ops_people, action_claims, stock_levels view) |
| Rules | `src/lib/ops/service.ts` (createOrder, recordPayment, clearForFulfilment, decideLine, setLineSku, markProcurementOrdered, receiveProcurement, receivePurchaseOrder, outForDelivery, markDelivered, completeInstallation, cancelOrder, setShopifyId, addNote, nextStep) |
| Storage | `src/lib/ops/store.ts` (interface), `memory-store.ts` (demo and tests), `supabase-store.ts` (live), `index.ts` (`getOpsStore()` picks one) |
| Numbers | `src/lib/ops/metrics.ts` |
| Sheet import | `scripts/import-sheets.ts`, `src/lib/ops/snapshot.ts` |
| Dashboard | `/` overview, `/orders`, `/orders/[id]` (all actions), `/revops`, `/inventory`, `/procurement`, `/dispatch`, `/installations`, `/orders/new`, Settings → Team roles. Server actions in `src/app/actions/ops.ts`. "Acting as" name cookie in the top bar. |
| Slack | `src/lib/slack/ops-cards.ts` (the live order card), `ops-modals.ts`, `ops-actions.ts`, `sale-form.ts` (phone, SKU search, products 2 and 3), `sync.ts` (dashboard changes refresh the Slack card and ping the next team), route `/api/slack/interactivity` |
| AI | `src/lib/ai/agent.ts`: Claude tool use over the read-only tools in `src/lib/ai/tools.ts`. Falls back to OpenAI, then to fixed reports. `/assistant` is a chat, `/briefing` gives a daily briefing. |
| MCP | `/api/mcp` (same read-only tools, needs `Authorization: Bearer <MCP_TOKEN>`) |
| Inventory screens | `/inventory` New orders (one card per order, Allocate all ready), `/inventory/backorders`, `/inventory/stock`, `/procurement` (Purchase orders), `/inventory/view` (by category or brand, team sheet status), `/inventory/sheet` (sheet sync: what came in, what needs a look, sheet vs app). Rules in `service.ts` (`allocateOrder`, `allocateReadyOrders`, `applySheetRows`). |
| Team sheet sync | No scripts. The app reads Inventory Masterbase (Ritika's sheet, readable by link) as CSV every 5 min (`src/lib/sheets/run.ts` `pullTeamSheet`, on page visits, cron and `/inventory/sheet`) and applies rows dated on/after 30 Oct 2026 through `applySheetRows`. No settings needed on the live site (`APP_MODE=live`); demo stays off. Optional overrides: `SHEET_SYNC_FROM` (date or `off`), `SHEET_SYNC_TOKEN`, `INVENTORY_SHEET_ID`, `INVENTORY_SOURCE_CSV` (new stock, dispatches, returns; unknown SKUs added as products). Bhavya's copy mirrors Ritika's with `=IMPORTRANGE` and pulls the app's stock with `=IMPORTDATA(/api/sheet/live-stock?key=…)` (the formula with its key is shown to admins on `/inventory/sheet`; the key is made from `DASHBOARD_ACCESS_CODE`). No sheet is written by the app. |
| Logins and roles | `src/lib/team-login.ts`: each person in Settings → Team roles signs in with a personal code (made from `DASHBOARD_ACCESS_CODE` + their Slack ID; shown to admins). They see only their areas, their dashboard buttons check their roles in `service.ts`, and history shows their name. The main access code is admin and never locks anyone out. `src/lib/ops-ui/actor.ts` `currentSession()`. |
| Guest code | Settings → Guest code (admins: make, replace, turn off): for someone outside the team. They see every card on the home, but only `GUEST_PAGES` (`/geo`, `/monitor`) open, read only; anything else shows "Ask BG" (`/ask-bg`). Rules in `src/lib/guest.ts`, enforced for every address in `src/proxy.ts` (closed unless listed). The code comes from `DASHBOARD_ACCESS_CODE` + a random version in `integration_settings` `guest_access`; a new version signs old guests out. On the live site `currentSession()` is admin only with the main code's own cookie. |
| Backups | `src/lib/backup.ts`: daily (Vercel Cron in `vercel.json`, 2 am IST, needs `CRON_SECRET`) gzip JSON of every table into the private Supabase Storage bucket `backups`, last 30 kept. System page: Back up now, Download latest. |
| MIS dashboard | `/mis` (home card "MIS Dashboard", admins only): the October-26 investor MIS as 7 one-screen tabs (Overview, P&L, Category & brand, Sales team, Operations, Products, Demos); every number opens its source. Snapshot, not live. The numbers never go in git (public repo): localhost reads `data/mis-oct26.local.json`, the live site reads the private Supabase Storage bucket `mis` (upload with `npx tsx --env-file=.env.local scripts/push-mis.ts`). Code in `src/features/mis/`. |
| Sales Monitoring and Sales Map | `/monitor` and `/geo`, one dated snapshot per month with a month switch (`src/lib/months.ts` lists the months). Never in git: `data/ism-<mon><yy>.local.json` and `data/geo-<mon><yy>.local.json` on localhost, private bucket `mis` on the live site (`ism-dec26.json`, `geo-dec26.json`; November's map is `geo-latest.json`). Build from the Sales Masterbase Excel: `scripts/ism/build-snapshot.py <file> "December 2026"` and `scripts/geo/from-smb.py <file> "December 2026"` (city from the PIN code). To put a month live, press **Add month** on either page (founders and admins, `src/app/actions/months.ts`) and choose both files. Monitoring leaves out cancelled, not confirmed and refunded orders; the map keeps refunds. Rows finance has not filled use Link Price. Margin shows only when at least half the sales have a cost; EBITDA only when the file has that month's "<Mon> NM" tab; targets only when CDE LEVEL is dated that month. |
| Simple dashboard and roles | `src/components/simple-shell.tsx`: top bar, menu button, role switch Sales / Inventory / Admin (`src/lib/app-roles.ts`: signed `epik_role` cookie, `pathAllowed`, `menuFor`). A personal code fixes the role. `currentActor()` carries the role's service roles and `canAct` checks them. Everyone can open every post-sales area (`/post-sales` cards: Sales and payment, Order view, Inventory view, Logistics and installation, plus the salespeople's link with By salesperson); the role decides what they can change. Settings, System, Payment review and Overview stay Admin only (More). Order card `/orders/[id]`; old detailed page `/orders/[id]/full` (Admin). Statuses show as team sheet codes: NEW, WAITING_STOCK, CONFIRMED, EPIK_OFD, EPIK_DELIVERED, EPIK_CANCELLED. |
| Order status (simple flow) | From `ORDER_STATUS_FROM` (default 2026-11-01; orders before it were deleted on 14 Nov) every sale goes straight to logistics. `/logistics` (Delivery → Order status): logistics picks New sale, Waiting for stock, Ready to dispatch, Out for delivery, Delivered, On hold or Cancelled (`setDeliveryStatus` in `service.ts`; moves the stage only, never stock, and refuses orders with stock booked in the app). Status words in `src/lib/ops/delivery-status.ts`. |
| Payment approval (Sales) | From `PAYMENT_APPROVAL_FROM` (default 2026-11-15 14:00 IST; older orders count as approved) every new sale waits for Sales to approve its payment before logistics sees it. Sales and payment page: "Approve payment" popup with Full paid / Partial paid / Without payment (note) / Cancel order, then a "Sent to logistics" box (`src/components/ops/payment-approval.tsx`, `approvePayment` in `service.ts`). Logistics shows these under "Payment pending", greyed, with no status picker, and `setDeliveryStatus` refuses them. Shopify is the truth for money: `followShopifyPayment` (`src/lib/shopify/orders.ts`) records what Shopify shows as paid on every order with a #PIK, and paid or partly paid on Shopify skips approval. Every Shopify order comes in: website, Sagepilot, and drafts typed in Shopify (linked to the one matching Slack sale; with none, after 3 hours it becomes its own order, channel "Draft Orders", no POC; two possible matches are left alone). App → Shopify payment needs `SHOPIFY_PAYMENT_SYNC=on` (app-made orders only). The Sales page runs the Shopify check on visit. |
| Salespeople's status page | `/status/<token>`: no login, read only, phone first. Opens on Team: this month's numbers and a bar per CDE (delivered / on the way / not started, `src/lib/ops-ui/team-board.ts`); tap a name for that person's orders, tap an order for the same card as the dashboard (`src/components/ops/order-card-view.tsx`, no status picker, tap-to-call). "All orders" tab has search and status chips. The token comes from `PUBLIC_STATUS_TOKEN` (set a new one to cut off a leaked link) or is made from `DASHBOARD_ACCESS_CODE`. Allowed in `src/lib/access.ts`; page in `src/app/status/[token]`. Copy the link on `/logistics`. |
| CD tracking page and SMB status | `/track/<token>`: no login, read only, phone first, no links out. Orders are the app's own (Shopify and Slack, since `ORDER_STATUS_FROM`) joined to the Sales Masterbase "Sales Tracker" by #PIK (or phone when there's no #PIK yet), plus SMB-only orders: each once (`mergeOrders` in `src/lib/sheets/smb-orders.ts`). Status from SMB "Logistic Status" (codes in `CODES`; Delivery Status shown too). The SMB is never touched: the app reads a separate **live copy** sheet (A1 `={IMPORTRANGE(SMB,"Sales Tracker!A2:B"), …}`, formula in `src/components/track/smb-connect.tsx`), shared by link; its link is saved in the database (`integration_settings` key `cd_tracking_sheet`, `src/lib/app-setting.ts`), set on Logistics → CD tracking (admins), no env var. Home: donut of all orders by stage + names (type name or initials) with a stage bar each → a CD's donut + orders (filter box) → one order (parcel-style tracker Ordered → Confirmed → Packed at the hub → Shipped → Delivered, `track-timeline.ts`; "See all updates" from the order history, where `followSheetStatus` logs each change the SMB shows (type `smb`, last seen per order in `integration_settings` `smb_seen`); "Tell the customer" line by OpenAI; product + serial, Call, address). Names: only POC names the SMB uses, no test names; when the live copy carries the SMB CD_NAMES tab (a "cd Name" column, e.g. T1 `=IMPORTRANGE(SMB,"CD_NAMES!A1:A")`) only names on that list (`readCdList`, `listKeyFor`). Footer: email bhavya.goyal@getepik.in. Names: `pocKey` drops roles and word order; app spellings matching no SMB name are matched once by OpenAI and saved (`poc_aliases`, `src/lib/ai/track-ai.ts`). `followSheetStatus` in `service.ts` copies the SMB status onto app orders by #PIK (stage only, history "Sales Masterbase", no Slack pings; skips app-stock orders, payment-pending and cancelled), run by `followSmb()` after visits to /track, /logistics, /sales, /status at most every 2 min. Same link key as the status page (`PUBLIC_STATUS_TOKEN`); copy it on `/logistics`. |
| Sales sheet (salesmasterbase) | `src/lib/sheets/sales-sheet*.ts`, `google-sheets.ts`: each sale becomes a row, then status, #PIK, driver and dates follow. Columns are matched by heading name (`sales-sheet-map.ts`); an `EPIK order` column is added at the end if missing; the team's own columns are never touched. Connected by the small Apps Script in the sheet (`docs/sales-sheet-apps-script.gs`, deployed as a web app; its link in `SALES_SHEET_SCRIPT_URL`, which is a secret), or by a service account (`SALES_SHEET_ID` + `GOOGLE_SERVICE_ACCOUNT_JSON`). Off until one is set. Writes at once after each change, plus a sweep on `/logistics` visits and the 10-minute cron. |
| AI sale reader (Slack) | Off until `SLACK_AI_SALES=on` (plus `OPENAI_API_KEY` or `ANTHROPIC_API_KEY`). A salesperson writes a sale in plain words in the sales channel, no /sale. The AI (`src/lib/ai/sale-reader.ts`) fills the long form's fields and the form's own checks (`readOrderFields`) decide what's missing. The bot asks in the thread only when a must-have is missing (customer, phone, product, offered price, payment status) or a product could be several items (buttons); it re-reads the whole thread on each reply. Otherwise the order is made at once, its card posted inside the salesperson's thread (one block per sale in the channel; `threadRoot()` keeps the card's notes in that thread), same card, Shopify, dashboard, SMB sheet and Sales Records as the form, and the "Done" note lists any small things still missing (hub, address, sale source…); replies to it go into the order's notes. "Generate/send payment link" always means To be collected by Payment link; a warranty sold on its own is a warranty line, not the product. Payment updates and chat are left to the old rules. Slack flow in `src/lib/slack/ai-sale.ts`, live wiring and the shared after-sale steps in `src/lib/slack/sale-finish.ts`. Needs `channels:history` for thread replies. |
| Warehouse (WMS) | `/wms` (Warehouse role, or Inventory/Admin), on in demo and live (`WMS=off` hides it); on live it shows a "one step left" note until `0006_wms.sql` is run, and the order card, menus and other pages carry on as before. **Receive:** POs with vendor, hub, billed to, terms, prices incl. GST (`PO-EPIK-26-27-0001`); scan serials against a PO (scanner, camera where the browser can, or typing), each scan checked (in stock, from the sheet too, dispatched before, twice), condition + photo, damaged on hold, `EPK-U-000123` for no barcode. **Dispatch:** scan units against an order (wrong product blocked), 3PL + AWB + tracking link (from the partner's `{awb}` pattern in Lists) or our delivery person; order goes out for delivery, the order card shows "Units sent" with serial, AWB and Track; delivered (cash), failed (RTO, order on hold), back in warehouse. **Returns:** RMA cases (open from the sold serial, approve/reject, reverse pickup with AWB, receive back with serial match, restock/open box/to vendor/demo/scrap, replacement dispatched and linked, refund/shipping/repair/recovered, net cost); send back to vendor with the credit note shared over the returns. **Units:** status changes (QC, demo out, hub moves, write-off by procurement/admin), full history. **Counts:** blind count per hub, missing / at another hub / not in records, fix (move here, mark lost). **Reorder:** DOH/cover days per SKU from customer dispatches (thresholds in `domain/replenish.ts`). **Dashboard, Day report** (opening/in/out/back/closing per SKU from the ledger), CSV downloads (`/api/wms/export/units|shipments|returns|reorder`). **Switch-over** (`/wms/switch`, admin): one unit per unit of today's ledger stock (sheet serials kept, the rest get EPIK labels), go-live steps. Every unit move goes through `moveUnit` in `flows.ts`, which keeps the one ledger (`stock_movements`) right; receiving goes through `receivePurchaseOrder`. Warehouse role sees no prices or costs. Code in `src/features/wms/` (`service.ts`, `flows.ts`, `insights.ts`, pure rules in `domain/`), tables in `supabase/migrations/0006_wms.sql` (not applied to live yet). Plan and decisions in `docs/inventory/` (not in git). |
| Inventory Management System (IMS) v1 | `/ims` (home card), built fresh, nothing shared with Post-sales or `/wms`. Dark design (`src/features/ims/ims.css`), pill nav: Overview (4 KPIs with change chips vs the previous period, stock value over 90 days rebuilt from serial in/out dates, category donut, daily AI insight, activity heatmap, stock health gauge, needs attention, latest stock in), Stock (category cards, search by product or serial, views; product page with serials, inwards, dispatches, PO lines; admin can set the category), Stock in (live Inward Sheet grouped by invoice + bills added here; Editor: Add stock from a bill = upload photo/PDF, OpenAI reads it (`bill-reader.ts`), lines matched to products (`matchProducts`), editor checks, adds serials, saves), Dispatch (Dispatch Tracker with delivery status; Editor sets a status), Incoming (Procurement list PO lines less units received; Editor sets status + ETA), Finance (inventory money only, at cost incl. GST: stock value bought vs SOR, days of stock, turns, 90+ days, not moving, month in vs out with sell-through, by category, vendor, billed-to entity, hub, top cash, slow movers; no sale prices or margins), Admin (sources, how stock moves, data checks (kept off the dashboards), category fixes). Ask = OpenAI chat in a slide-out (⌘K), tools in `chat.ts`. Period picker `?r=7d|30d|mtd|90d`. Roles by switch (cookie `epik_ims_role`): Viewer (founders/investors, sees everything incl. money), Editor (+ bills and statuses), Admin (+ admin page). Reads 6 tabs every 2 min (`sources.ts`): Masterbase "Inventory Masterbase" (stock truth) and "Dispatch Tracker", Procurement "Inward Sheet -Sale unit" and "Procurement list", Tracker "Current Stock" (cost per SKU, cross-check) and "In warehouse" (category, list price). Links in `integration_settings` `ims_sources` (Admin page) or `data/ims-sources.local.json`; never in git. Model `domain/model.ts` (`buildSnapshot`; costs filled from serial inwards, Tracker COGS, SKU median, PO price), `domain/categories.ts` (13 categories by name rules, sheet hints, admin choice in `ims_categories`), `domain/app.ts` (bills, statuses). App entries in `ims_receipts` / `ims_status` (`supabase/migrations/0007_ims.sql`, `store.ts`), bills in private bucket `ims-bills`; bills merge with the sheets by serial or invoice+SKU so nothing counts twice; saving waits until 0007 is run. Tests `tests/ims.test.ts`. |
| EPIK HQ (founders and investors) | `/hq` (home card "EPIK HQ", founder/admin), own light look (`src/features/hq/hq.css`, coral, EPIK logo). Every tab fits one 13" laptop screen without page scroll (`.hq-wrap.is-fit` + `.hq-screen` rows share the height; long tables scroll inside their card; normal scrolling below 1000 px wide or 620 px tall). Header: tabs, period switch and freshness bar, Ask (slide-out chat, ⌘K, `AskButton`), Sources. Overview: 8 headline tiles (NMV with trend, GMV, NM %, NM after ads, Meta spend, CAC, ROAS, delivered), NMV per day, GMV → NM after ads steps, top categories, top CDEs, delivery and cash, insights. Tabs: Unit economics, Marketing (campaigns grouped by the category they sell so no sale counts twice), Team, Customers, Delivery, Sources (`/hq/admin`). From 1 Nov 2026 only. Period picker `?r=mtd|7d|30d|lm|all`. Live, read every 2 min (`sources.ts`): the **Sales Feed** tab of the live copy sheet (A1 `=IMPORTRANGE(<SMB link>,"Sales Tracker!A1:CJ")`, found by name; the SMB stays private) and every monthly tab of the Getepik Tracker (Meta). Sheet links in `integration_settings` `hq_sources` (Sources page) or `data/hq-sources.local.json`; never in git. Columns by heading (`domain/smb.ts`, `domain/meta.ts`). Rules in `domain/metrics.ts`: cancelled, refunded, NOT CONFIRMED and fraud left out; finance columns where filled (GMV(RSP) Value Pre Disc, NMV Value Inc/Excl GST), Link Price for the newest orders until finance fills them; NM only on rows with a COGS ("Update data" = no cost yet, shown as such); CAC = Meta spend ÷ new customers; ROAS = NMV ÷ Meta spend. Sources page shows our sums vs the SMB's row-1 totals and Meta monthly totals (all match). Ask = OpenAI (`ask.ts`). Campaign → category guess in `CAMPAIGN_CATEGORY` (AF = Kitchen, AP = Air Purifier: not confirmed). Tests `tests/hq.test.ts`. |
| PostHog Analysis: Why they leave | `/posthog` first tab. Live PostHog questions in `src/features/posthog/why-queries.ts` (one person counted once), reasons and wording in `why.ts`, page in `ui/why.tsx`. A reason shows only when the numbers support it (`apart`, `luck`), with a comparison, how sure (seen, likely, hint), the doubt and the fix. In-app payment is compared only between visitors from Instagram and Facebook ads. "Checked, and not the reason" lists what the data clears. Address reasons read button texts (Place Order, Use my current location), so a renamed button needs an edit there. Tests `tests/posthog.test.ts`. |
| Open call rate | `/call-rate`. Calls up to the last Cockpit read come from the private file (`call-rate.json`, bucket `mis`); every later call is read live from PostHog (`src/features/call-rate/live.ts`, kept 15 minutes), so it updates by itself with no cron. PostHog has about 9 in 10 calls and the same rate within 1 to 5 points a day (14 to 23 Dec overall: 56.6% against 56.8%), but no expert names, call results or bookings, and no phone for about a quarter of calls. Uploading a newer Cockpit list moves the join by itself. **Export all calls** (Excel with Summary, All calls, Requests, Booked calls; or CSV) is built fresh by `/api/call-rate/export` (`export.ts`), founders and admins only. **In Claude:** `/api/mcp/calls/<key>` (`mcp.ts`), a separate MCP with 3 read-only tools (rate, people to call back, requests) and nothing else from the app; one link, no sign-in, made in Settings → Call rate in Claude (`calls_mcp` setting: version, phones shown in full or last 4 digits). **Hourly tab** (`ui/hourly.tsx`): a store by hour table (received / missed; tap a cell for CDEs allocated by category, planned breaks, and who was on an instant or booked call at each missed call: `hourCell` in `roster.ts`, `ui/cell.tsx`), calls received and missed per hour, why each was missed, what to do, and one line per CDE; day and store filters. Reasons come from the app first, then the CDE roster: shifts, week offs, planned breaks, daily login log, and who was on a call then (`roster.ts`, each marked Recorded or Likely). Calls for a category with its own desk (Dreame, Ecovacs, Mobile, Dishwasher, Air purifier, Curapod: `DESKS`) count only that desk. Starts on the first day of the login log. The roster names staff, so it is never in git: admins upload the workbook with Update roster (`roster-file.ts` reads tabs Curioso Store, Retail Store, CDE Idle Time, CDE Idle Data; saved in `integration_settings` `call_roster`), and localhost falls back to `data/call-roster.local.json`. After the log ends, usual shifts are used until a new roster is uploaded. Tests `tests/calls-mcp.test.ts`, `tests/call-roster.test.ts`. |
| Price Difference Analysis | `/prices` (home card, founder/admin): getepik.in next to Amazon, Flipkart, Vijay Sales and brand stores, same product and size. Skyline, shop by shop, brands, table, a panel behind every number, Excel file, and **Check matches** (yes/no on look-alikes, "A price is for another product" on a wrong one; answers in `integration_settings` `price_matches`). Data is a dated file, never in git: `data/price-gap.local.json` on localhost, private bucket `mis` (`price-gap.json`) on the live site (`scripts/prices/push.ts`, or upload by hand in Supabase). **Refresh:** `npx tsx scripts/prices/run.ts own`, `vijay` and `flipkart --minutes 60` (can run together, resumable), then `build`, then upload. Raw reads stay in `data/raw/prices`. Matching in `src/features/prices/match.ts`: exact (model code), likely (name, size, RAM, network all agree), check (a person decides; never counted). `merge.ts` keeps older Amazon and brand store prices with their date. Follows robots.txt and stops when a shop refuses; Amazon is not read directly, Croma and Reliance Digital do not allow it, quick commerce prices change by pincode. Tests `tests/prices.test.ts`, `tests/price-match.test.ts`. |
| System page | `/system` (Command → System): the notebook flow Sales → RevOps → Inventory → Logistics and the notes (backup, AI/MCP, logins, health), each green/amber/red with the one thing to fix. |
| Speed fixes | No database health check on every page (`quickHealth`), faster Slack thread lookup, lighter blur in CSS, loading skeletons |

The older Slack-text system (Slack inbox, Sales Records, Salespeople, Exceptions, Activity Log) still works. It is under "More" in the sidebar.

**Tests:** `npm test` should report 445 passing. `npx tsc --noEmit` and `npm run lint` should be clean.

### The imported data

`data/ops-seed.local.json` was built from the three company sheets: Inventory Tracker, Installation Tracker and Procurement sheet. It holds customer names, phones and costs, so **it must never be committed** (`.gitignore` already excludes `data/*.local.json`). It contains:

- 2,752 products
- 1,595 units in stock across 344 SKUs (about ₹2.07 crore at cost)
- 131 open PO lines (612 units incoming)
- 1,228 orders, 173 of them still open
- 454 installations

Problems found in the data (show them; don't hide them):

- 39 booked order lines use a SKU with no stock in Current Stock. They land in "Inventory check" for a decision.
- 132 order lines have no SKU. Inventory has to map them.
- Orders that came only from "Booked Orders" have no customer name or deal price, because the sales sheet (SMB) wasn't shared. They show "Customer on #PIK…" and the list price, with a note.

## 4. Run it on localhost

```bash
npm install
APP_MODE=demo npm run dev
```

Open http://localhost:3000.

- `APP_MODE=demo` uses the imported sheet data in memory. It doesn't touch Supabase, so it is safe to click everything. Changes are lost when the server restarts.
- Without `APP_MODE=demo`, the app reads `.env.local`. If that says live, it uses the real Supabase, which needs step 5.2 first.

## 5. Ship to Vercel (do this in order)

Vercel is connected to GitHub. **Pushing to `main` updates the live site.** Pushing any other branch creates a separate preview link with the same settings. Use a preview first: the new code has only been tested on demo data, not on the real Supabase.

1. **Clean up and push a preview** (Claude Code does this):
   ```bash
   git checkout -b ops-platform
   git rm src/components/overview-screen.tsx src/lib/ai/ground.ts src/lib/ai/openai.ts src/lib/ai/queries.ts
   npm install && npm test && npx tsc --noEmit && npm run lint
   git add -A   # check data/ and .env* are NOT staged
   git commit -m "Add order flow from sale to installation, stock ledger, Slack order cards, Claude assistant and MCP server"
   git push -u origin ops-platform
   ```
2. **Database** (Bhavya does this on the website):
   - Open Supabase → SQL Editor → New query.
   - Paste the whole of `supabase/migrations/0002_operations.sql` and click Run. It only adds tables, so existing data is safe.
   - If `0001_init.sql` was never applied, run that first.
3. **Load the sheet data into Supabase** (Claude Code does this, once):
   ```bash
   set -a; source .env.local; set +a
   npx tsx scripts/import-sheets.ts --seed data/ops-seed.local.json --push
   ```
   `.env.local` must hold the live `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Running it again is safe: orders already present and existing stock are skipped.
4. **Vercel settings** (Bhavya does this on the website): Project → Settings → Environment Variables, for Production and Preview. Add:
   - `ANTHROPIC_API_KEY`: turns on the Claude assistant.
   - `ANTHROPIC_MODEL`: optional, default `claude-sonnet-4-5`.
   - `APP_BASE_URL`: `https://salesmasterbase.vercel.app`
   - `MCP_TOKEN`: optional; a long random string.
   - `SLACK_REVOPS_CHANNEL_ID`, `SLACK_INVENTORY_CHANNEL_ID`, `SLACK_LOGISTICS_CHANNEL_ID`: optional; team pings.
   - `SALES_SHEET_SCRIPT_URL` (the sheet script's web app link, ends in /exec), `SALES_SHEET_TAB` (optional; first tab if empty), `SALES_SHEET_ID` (optional; the sheet link, for the Open sheet button): sales into the sheet.
   - `PUBLIC_STATUS_TOKEN`: optional; a long random string for the salespeople's status link. `ORDER_STATUS_FROM`: optional start day (YYYY-MM-DD).

   Existing variables stay as they are: `APP_MODE=live`, Supabase keys, Slack keys, `DASHBOARD_ACCESS_CODE`.

   Also set Project → Settings → Functions → Region to the same region as the Supabase project (Mumbai → `bom1`). This is the biggest speed win when live.
5. **Check the preview link** (Vercel → Deployments → the `ops-platform` one):
   - Overview loads with real numbers.
   - Orders lists orders, and an order page opens.
   - Inventory shows stock.
   - Create one test order on New order and take it through every step.
   - Cancel the test order at the end.
6. **Go live:** on GitHub, open a pull request from `ops-platform` to `main` and merge it. Vercel deploys production automatically in about 2 minutes.
7. **Slack app** (Bhavya, at api.slack.com/apps → SalesMasterbase):
   - Interactivity & Shortcuts: set both the Request URL and the Select Menus **Options Load URL** to `https://salesmasterbase.vercel.app/api/slack/interactivity`.
   - Bot scopes: `chat:write`, `commands`, `users:read`, `channels:history`, `groups:history`. Reinstall the app if Slack asks.
   - Post a fresh New sale button from Settings, then try one sale in Slack.
8. **Roles:** in Settings → Team roles, add each person's Slack user ID and role. Until then, everyone can press everything.

After this, the normal loop is: change code → `git push` to `main` → Vercel updates the site by itself.

## 6. Before calling it production-ready (checklist)

- [ ] `npm test`, `npx tsc --noEmit`, `npm run lint` and `npm run build` all pass.
- [ ] The preview works against real Supabase: list, detail, every action, stock numbers correct after reserve, dispatch and cancel.
- [ ] Two people pressing Reserve on the last unit: one wins and the other gets a clear message.
- [ ] Slack: sale → card appears; each button works; the card updates; the thread gets a one-line note.
- [ ] A change on the dashboard updates the Slack card.
- [ ] No customer data in git (`git log --stat` shows no `data/` files).
- [ ] **The GitHub repo is private.** It is currently public, and anyone can read the code.
- [ ] Pages load in under about a second on the live site.

## 7. How to work in this repo

- Next.js 16 has breaking changes. Read `AGENTS.md` and the guides in `node_modules/next/dist/docs/` before using an API you're unsure of. Middleware is `src/proxy.ts`.
- All order, stock and payment changes go through `service.ts`. Add new rules there, with a test in `tests/ops-service.test.ts`.
- Tests use `MemoryOpsStore` with `buildDemoSeed()`, never the private seed file.
- Keep wording plain and short, and keep the dark glass style already in `globals.css`.
- Never commit `.env*` or `data/*.local.json`.
- When changing the database, add a new migration file (`0003_…sql`). Never edit one that has already been applied.

## 8. Known gaps (fix soon)

- Shopify order is not created automatically. RevOps can paste the `#PIK` number with "Link Shopify".
- No button in Slack for receiving a whole brand PO. This is on the Procurement page.
- The orders list stage counts ignore the search, hub and POC filters.
- The stock table loads up to 5,000 rows, then pages on the server.
- Login is one shared dashboard code. Individual logins (Supabase Auth) are needed before many people use the website. The "Acting as" name is only a label.
- Returns, replacements and demo units are not handled yet.
- The claude.ai web connector cannot use the MCP server, because it needs OAuth. Claude Code works: `claude mcp add --transport http epik-ops https://salesmasterbase.vercel.app/api/mcp --header "Authorization: Bearer <MCP_TOKEN>"`.

## 9. Next things to build (in order)

1. **Shopify auto-create:** when an order is created, create the `#PIK` order through the Shopify Admin API and store it. Needs a Shopify custom app token with order write access.
2. **Individual logins and roles on the website**, so the history shows real names.
3. **Goods received in the app:** the Telegram invoice bot that writes the Inward sheet should call the app instead. Then the app owns stock fully and the sheets become read-only exports.
4. **Excel export** of orders, stock and dispatch for finance.
5. **Returns and replacements** (`EPIK_RTV`, Replacement).
6. **WhatsApp or SMS updates** to customers on dispatch and delivery.

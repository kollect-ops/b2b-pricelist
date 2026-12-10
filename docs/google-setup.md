# Google setup

The Worker reaches Google through a **service account** (a robot account), not a person's login. It can only **read** the catalog workbook and only **send** mail as one mailbox. It cannot read anyone's inbox.

Do this signed in as a **kollectinc.com** Google Workspace admin.

## 1. Cloud project and APIs
1. https://console.cloud.google.com → project picker → **New project** → name `kollect-order-portal` → Create, and select it.
2. Enable the **Google Sheets API** and the **Gmail API** (APIs & Services → Library).

## 2. Robot account and key
1. IAM & Admin → **Service accounts** → **Create service account** → `order-portal` → Create and continue → Continue → Done (no project roles).
2. Copy its email (`order-portal@kollect-order-portal.iam.gserviceaccount.com`) and its **Unique ID** (a long number; the "client ID").
3. Open it → **Keys** → Add key → Create new key → JSON. The file is a password: don't email or commit it.
4. In the repo folder: `npx wrangler secret put GOOGLE_SERVICE_ACCOUNT < ~/Downloads/<file>.json`, then delete the file and empty the Trash.

If Google says "Service account key creation is disabled", your organisation blocks keys by policy: stop and ask Claude.

## 3. Share the catalog workbook
Open the price list workbook → **Share** → paste the robot's email → **Viewer** → untick Notify → Share. Put the workbook ID (the long part of its URL between `/d/` and `/edit`) in `CATALOG_SHEET_ID` in `wrangler.jsonc`.

## 4. Let it send order emails (domain-wide delegation)
1. https://admin.google.com → Security → Access and data control → **API controls** → **Manage domain-wide delegation** → Add new.
2. Client ID: the Unique ID from step 2. OAuth scopes: `https://www.googleapis.com/auth/gmail.send` (only this one).
3. Authorise. `ORDER_SENDER` in `wrangler.jsonc` is the mailbox it sends as.

## 5. Retire the old access
Once the new portal works, remove the Replit app's Google OAuth client / refresh token (Google Account → Security → Third-party access) and disconnect the Replit Gmail connector.

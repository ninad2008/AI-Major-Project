import "server-only";
import crypto from "node:crypto";
import { getGoogleSheetsConfigStatus, getServerEnv } from "@/lib/env";
import { MASTER_SPREADSHEET_HEADERS, rowToCells } from "@/lib/automation/spreadsheet";
import type { MasterSpreadsheetRow } from "@/lib/automation/types";

export interface GoogleSheetsSyncResult {
  status: "SYNCED" | "SKIPPED" | "FAILED";
  message: string;
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function fetchGoogleAccessToken(serviceAccountJson: string): Promise<string> {
  const creds = JSON.parse(serviceAccountJson) as {
    client_email?: string;
    private_key?: string;
    token_uri?: string;
  };

  if (!creds.client_email || !creds.private_key) {
    throw new Error("GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON is missing client_email or private_key.");
  }

  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: creds.client_email,
      scope: "https://www.googleapis.com/auth/spreadsheets",
      aud: creds.token_uri || "https://oauth2.googleapis.com/token",
      exp: now + 3600,
      iat: now,
    })
  );

  const signingInput = `${header}.${claim}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = base64UrlEncode(signer.sign(creds.private_key));
  const assertion = `${signingInput}.${signature}`;

  const tokenRes = await fetch(creds.token_uri || "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });

  const tokenData = (await tokenRes.json().catch(() => null)) as {
    access_token?: string;
    error_description?: string;
  } | null;

  if (!tokenRes.ok || !tokenData?.access_token) {
    throw new Error(
      tokenData?.error_description ?? `Google OAuth token exchange failed (${tokenRes.status}).`
    );
  }

  return tokenData.access_token;
}

export async function appendRowToGoogleSheets(
  row: MasterSpreadsheetRow,
  tabName: string
): Promise<GoogleSheetsSyncResult> {
  const config = getGoogleSheetsConfigStatus();
  if (!config.configured) {
    return {
      status: "SKIPPED",
      message: "Google Sheets credentials are not configured in .env.",
    };
  }

  const env = getServerEnv();
  const values = rowToCells(row);

  try {
    if (config.mode === "service-account") {
      const token = await fetchGoogleAccessToken(env.GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON);
      const safeTab = tabName.trim() || "StudyLens Log";
      const range = encodeURIComponent(`'${safeTab.replace(/'/g, "''")}'!A:H`);
      const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        env.GOOGLE_SHEETS_SPREADSHEET_ID.trim()
      )}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;

      const res = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          majorDimension: "ROWS",
          values: [values],
        }),
      });

      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`Google Sheets API error (${res.status}): ${body.slice(0, 200)}`);
      }

      return {
        status: "SYNCED",
        message: `Appended row to Google Sheets tab "${safeTab}".`,
      };
    }

    // Webhook mode (Google Apps Script Web App)
    const webhookRes = await fetch(env.GOOGLE_SHEETS_WEBHOOK_URL.trim(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tabName: tabName.trim() || "StudyLens Log",
        headers: MASTER_SPREADSHEET_HEADERS,
        row: values,
        record: row,
      }),
    });

    if (!webhookRes.ok) {
      throw new Error(`Google Sheets webhook returned HTTP ${webhookRes.status}.`);
    }

    return {
      status: "SYNCED",
      message: "Appended row via configured Google Sheets webhook.",
    };
  } catch (err) {
    return {
      status: "FAILED",
      message: err instanceof Error ? err.message : "Google Sheets sync failed.",
    };
  }
}

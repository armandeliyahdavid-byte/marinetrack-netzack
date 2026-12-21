import { google } from "googleapis";
import dotenv from "dotenv";

dotenv.config();

/**
 * Vérifie si les variables OAuth2 Google sont présentes dans .env
 */
export function isGoogleConfigured() {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID &&
    process.env.GOOGLE_CLIENT_SECRET &&
    process.env.GOOGLE_REFRESH_TOKEN
  );
}

function getOAuth2Client() {
  if (!isGoogleConfigured()) {
    throw new Error("Variables GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REFRESH_TOKEN manquantes dans .env");
  }
  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET
  );
  oauth2Client.setCredentials({
    refresh_token: process.env.GOOGLE_REFRESH_TOKEN
  });
  return oauth2Client;
}

/**
 * Crée un brouillon Gmail (sans envoi automatique).
 */
export async function createGmailDraft({ to, subject, body }) {
  const auth = getOAuth2Client();
  const gmail = google.gmail({ version: "v1", auth });

  const encodedSubject = `=?UTF-8?B?${Buffer.from(subject, "utf-8").toString("base64")}?=`;
  const rawMessage = [
    `To: ${to}`,
    `Subject: ${encodedSubject}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "",
    body
  ].join("\r\n");

  const encodedMessage = Buffer.from(rawMessage, "utf-8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  const res = await gmail.users.drafts.create({
    userId: "me",
    requestBody: {
      message: { raw: encodedMessage }
    }
  });

  return { draftId: res.data.id, status: "draft_created" };
}

/**
 * Sauvegarde un texte / compte-rendu dans le dossier Google Drive configuré.
 */
export async function saveNoteToDrive({ title, content }) {
  const auth = getOAuth2Client();
  const drive = google.drive({ version: "v3", auth });

  const fileMetadata = {
    name: title,
    parents: process.env.GOOGLE_DRIVE_FOLDER_ID
      ? [process.env.GOOGLE_DRIVE_FOLDER_ID]
      : undefined
  };

  const media = {
    mimeType: "text/plain",
    body: content
  };

  const res = await drive.files.create({
    requestBody: fileMetadata,
    media,
    fields: "id, name, webViewLink"
  });

  return res.data;
}

<!--
  - SPDX-FileCopyrightText: 2026 Alex
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
# Mail Open Attachments

An unofficial add-on for the [Nextcloud Mail](https://github.com/nextcloud/mail) app. Click an attachment to open it in a new browser tab:

- **While you write an email:** Mail only lets you remove attachments. With this app you can open them, once they are saved with the draft or if they come from Files.
- **In received emails:** PDF files always open in a new tab. So do images and text files that Mail cannot preview, often because the sender did not label them properly.

The browser shows PDF files, common images and text. Other files are downloaded. HTML files are shown as source text, and SVG images are downloaded, as both could contain scripts.

Previews while writing are also proposed for Mail itself in [nextcloud/mail#13161](https://github.com/nextcloud/mail/pull/13161).

## Install

You need Nextcloud 32 to 35 with the Mail app.

1. Download `mail_open_attachments.tar.gz` from the [releases](https://github.com/AlxndrJhn/mail_open_attachments/releases).
2. Unpack it into the `custom_apps` (or `apps`) folder of your Nextcloud.
3. Enable **Mail Open Attachments** in the app settings, or run `occ app:enable mail_open_attachments`.

Mail's files are not modified, so its updates work as usual. Disable the app to go back to Mail's own behaviour.

## Limitation

A file that you have just uploaded from your device cannot be opened yet. Save the draft, close it and open it again.

## How it works

Mail has no hook for this. The app loads a [small script](js/main.js) on the Mail page. It reads the address of a clicked attachment from the Vue component that shows it. This works with Vue 2 (Mail 5) and Vue 3 (Mail 6).

If an update of Mail changes these components, the script finds nothing and clicks do what they do in Mail. Please open an issue if that happens.

## Development

```
npm test          # unit tests, no dependencies needed
npm run package   # creates build/mail_open_attachments.tar.gz
```

After each new version of Mail, click an attachment in a reopened draft and a PDF in a received email.

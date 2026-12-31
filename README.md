<!--
  - SPDX-FileCopyrightText: 2026 Alex
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
# Mail Open Attachments

An unofficial add-on for the [Nextcloud Mail](https://github.com/nextcloud/mail) app. Click an attachment to open it in a new browser tab:

- **While you write an email:** Mail only lets you remove attachments. With this app you can open them, also right after you have added them.

  <img src="docs/draft.png" alt="Draft in Mail with the attachment invitation.pdf highlighted" width="700">

- **In received emails:** PDF files always open in a new tab. So do images and text files that Mail cannot preview, often because the sender did not label them properly.

  <img src="docs/received.png" alt="Received email with the attachment invoice.pdf highlighted" width="700">

The browser shows PDF files, common images and text. Other files are downloaded. HTML files are shown as source text, and SVG images are downloaded, as both could contain scripts.

Both are requested for Mail itself: opening attachments while writing in [nextcloud/mail#10278](https://github.com/nextcloud/mail/issues/10278) (proposed previews: [nextcloud/mail#13161](https://github.com/nextcloud/mail/pull/13161)) and opening received ones in a new tab in [nextcloud/mail#10291](https://github.com/nextcloud/mail/issues/10291).

## Install

You need Nextcloud 32 to 35 with the Mail app.

1. Download `mail_open_attachments.tar.gz` from the [releases](https://github.com/AlxndrJhn/mail_open_attachments/releases).
2. Unpack it into the `custom_apps` (or `apps`) folder of your Nextcloud.
3. Click your profile picture in the top right corner and open **Apps**.

   <img src="docs/apps-menu.png" alt="Profile menu of Nextcloud with the entry Apps highlighted" width="307">

4. Choose **Disabled apps** in the sidebar and click **Enable** next to **Mail Open Attachments**.

   <img src="docs/enable.png" alt="Apps page with Disabled apps and the button Enable of Mail Open Attachments highlighted" width="700">

Instead of steps 3 and 4 you can run `occ app:enable mail_open_attachments`.

Mail's files are not modified, so its updates work as usual.

## Limitations

A file that you have just added from your device is opened from your device:

- If you reload Mail, close the draft and open it again to view the file.
- If you change the file after adding it, your browser shows the new content or an error. The email contains the file as it was when you added it.
- If you add two files with the same name and size, the last one is opened for both.

## Uninstall

1. Open **Apps** as above, choose **Active apps** and click **Disable** next to **Mail Open Attachments**.
2. Choose **Disabled apps**, open the **…** menu next to **Mail Open Attachments** and click **Remove**.

   <img src="docs/remove.png" alt="Menu of Mail Open Attachments on the Apps page with the entry Remove highlighted" width="700">

Instead you can run `occ app:remove mail_open_attachments`. Mail then behaves as before. Reload it if it is open.

## How it works

Mail has no hook for this. The app loads a [small script](js/main.js) on the Mail page. It reads the address of a clicked attachment from the Vue component that shows it. This works with Vue 2 (Mail 5) and Vue 3 (Mail 6).

If an update of Mail changes these components, the script finds nothing and clicks do what they do in Mail. Please open an issue if that happens.

## Development

```
npm test          # unit tests, no dependencies needed
npm run package   # creates build/mail_open_attachments.tar.gz
```

After each new version of Mail, click a file that you have just added, an attachment in a reopened draft and a PDF in a received email.

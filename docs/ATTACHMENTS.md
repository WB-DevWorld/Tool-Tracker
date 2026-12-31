# File attachments

People can keep files with a tool, subscription or record, and a receipt with one payment. The files are stored in DonLoft. Tool Tracker's database keeps only where each file is and what it belongs to.

**State on 23 December 2026:** built and switched off. DonLoft offers app storage on staging only, so attachments can't be used in production yet. Until it is set up, each item's details have a Files heading with a line saying that file storage isn't connected yet.

## Who can do what

Every request is checked on Tool Tracker's server against the item the file belongs to. DonLoft knows the app, not its users.

| Action | Who |
| --- | --- |
| See and download | Anyone who can see the item |
| Add | Anyone who can change the item. Receipts on a subscription's payments: supervisors |
| Remove | Supervisors, and staff for files they added, while they can change the item |

A record waiting for approval takes no files. An approved record takes only payment receipts. Items in Trash can't get or lose files. Deleting an item for good removes its files.

Removed files go to DonLoft's Trash, which deletes them for good after 30 days. An hourly clean-up retries what failed.

## Limits

- 10 MB a file, 20 files an item, 250 MB a workspace. DonLoft gives the whole app 2 GB on staging.
- The staging and production proxies may stop an upload that takes over a minute.
- Files are always sent as downloads and never open as a page of this site.
- Tool Tracker does not scan files for viruses. DonLoft does where [its scanner](https://github.com/WB-DevWorld/DonLoft/blob/main/docs/33-file-safety.md) is switched on: a new file can't be opened until it passes, usually within seconds, and a blocked one never can. With or without the scanner, DonLoft refuses programs under another name and archives that open into far too much. The page says which of these happened.
- Workspace backups and collection share links don't include files.

## Set it up on staging

DonLoft's [guide for apps](https://github.com/WB-DevWorld/DonLoft/blob/main/docs/31-apps.md) is the authority for steps 2 to 4.

1. On the staging server, make a key. The private key stays in `.env` (mode 600) and is never pasted into a chat.

   ```sh
   cd /opt/tooltrack-v03-staging && umask 077
   openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out donloft.pem
   echo "DONLOFT_PRIVATE_KEY=$(openssl pkcs8 -topk8 -nocrypt -in donloft.pem -outform DER | base64 -w0)" >> .env
   openssl pkey -in donloft.pem -pubout
   rm donloft.pem
   ```

2. In AccessLobby, under Developer tools, register Tool Tracker as a *Service* with *Read and change* access to DonLoft, and paste the public key that step 1 printed. The owner must also own DonLoft there.
3. A second person, an AccessLobby reviewer, approves it.
4. In DonLoft, connect it on the Developers page with its ID.
5. Add `DONLOFT_APP_ID=<that ID>` to `.env` and run `docker compose up -d`.
6. Add, download and remove a small file on a test item. `docker compose logs api` names the reason if storage refuses.

To switch it off, empty `DONLOFT_APP_ID` and run `docker compose up -d`. Files stay in DonLoft, and people see their names but can't open them.

The registration ends after a year at most. Register again and enter the new ID in DonLoft and in `.env` before it does.

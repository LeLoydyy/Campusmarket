# Database backups

A GitHub Action (`.github/workflows/db-backup.yml`) copies the live Supabase database every day at
2:00 AM Philippine time. Each copy is encrypted with a password only you know, then kept for 30 days
under the repository's **Actions** tab.

**Why encrypted:** this repository is public, and anyone signed in to GitHub can download a public
repository's workflow files. The database holds names, campus ID numbers, phone numbers and messages, so a
backup must never be uploaded unencrypted.

**What's included:** every Campus Market table (accounts, stalls, products, orders, messages, events, logs…).
**Not included:** the product photos themselves. They are files in Supabase Storage; the database only
stores their addresses.

## Set it up (once)

1. **Get the connection string.** In Supabase: **Connect** → **Connection string** → **Session pooler**
   (port `5432`). Copy it and put your database password in place of `[YOUR-PASSWORD]`.
   Use the *Session* pooler: GitHub's servers can't reach the direct connection, and the transaction
   pooler (port 6543, the one the website uses) doesn't support backups.
2. **Make a backup password.** At least 16 characters; a few random words work well. Store it in a
   password manager or somewhere safe offline. **Without it the backups can't be opened, and it can't be
   recovered.**
3. **Add both as repository secrets.** On GitHub: the repository → **Settings** → **Secrets and variables**
   → **Actions** → **New repository secret**:

   | Name | Value |
   | --- | --- |
   | `SUPABASE_DB_URL` | The connection string from step 1 |
   | `BACKUP_PASSPHRASE` | The password from step 2 |

   Secrets are never shown again, not even to you, and GitHub hides them in logs.
   Never paste them into chat, issues or code.
4. **Test it.** **Actions** → **Database backup** → **Run workflow**. After a minute or two the run should
   be green with a summary like "Backup 2026-11-28_0200: 25 tables saved (encrypted)".

## Download a backup

**Actions** → **Database backup** → open a run → **Artifacts** → `campusmarket-db-<date>`. GitHub
downloads a `.zip` containing one `campusmarket_<date>.dump.gpg` file.

## Restore a backup

You need `gpg` (it comes with Git for Windows: use **Git Bash**) and `pg_restore` (install
[PostgreSQL](https://www.postgresql.org/download/) 17 or newer; you only need its command-line tools).

1. Unzip the download, then decrypt it. gpg asks for the backup password:

   ```bash
   gpg --output campusmarket.dump --decrypt campusmarket_2026-11-28_0200.dump.gpg
   ```

2. Restore it into a database. **Restoring into the live database replaces its tables with the backup's
   contents**, losing anything newer. Try it on a new, empty Supabase project first if you can.

   ```bash
   pg_restore --no-owner --no-privileges --clean --if-exists \
     --dbname "postgresql://postgres.xxxx:PASSWORD@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres" \
     campusmarket.dump
   ```

3. Delete the decrypted `campusmarket.dump` when you're done. It contains everyone's personal data
   unencrypted.

## Things to know

- **GitHub pauses scheduled workflows** in a public repository after 60 days without a commit, and
  emails the repository owner. Re-enable it under **Actions** → **Database backup**.
- **Changing the backup password** only affects new backups. Older ones still need the old password.
- **If a run fails** (for example, the Supabase password changed), GitHub emails whoever owns the workflow.
  Update the `SUPABASE_DB_URL` secret and run it again.

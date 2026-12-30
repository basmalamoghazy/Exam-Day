# Setting up Exam Day

The app runs without any of this. These steps add accounts and a database, and put it online.

## Accounts and database

Without this step the app still works, but saves only in the browser.

1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste all of [`supabase/schema.sql`](../supabase/schema.sql), and press **Run**.
3. Copy `.env.example` to `.env.local`. Fill in the project URL and the **publishable** (or `anon`) key. Never use a `secret` or `service_role` key.
4. In **Authentication > URL Configuration**, set the Site URL to your website, and add `http://localhost:5173/**` to the redirect URLs.
5. Restart `npm run dev`. The app now opens with a sign-in page.

**Emails.** Supabase's built-in email is only for testing: it is limited and may only reach members of your project. Before other people use the app, connect your own email service under **Authentication > Emails > SMTP Settings**. For a demo, you can turn off **Confirm email** in the Email sign-in settings instead. Password resets still need working email.

How it is protected and saved:

- **Row level security** in Postgres lets each student read and change only their own row. The key in the website is public by design, and gives no access on its own.
- Each student has one row with the whole plan as JSON. The database numbers every save, so an old copy on one device can't overwrite a newer one.
- `src/lib/saver.ts` groups quick changes into one save and keeps trying when the connection drops.
- Students can delete their account and everything in it from Settings.

## Put it online

**With GitHub Pages (automatic).** `.github/workflows/deploy.yml` tests, builds and publishes the site after every push to `main`.

1. In the repository, open **Settings > Pages** and set **Source** to **GitHub Actions**.
2. In **Settings > Secrets and variables > Actions > Variables**, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY` (the publishable key).
3. Open **Actions > Publish** and press **Run workflow**.
4. In Supabase, open **Authentication > URL Configuration**. Set the Site URL to the new address, and add the same address to the redirect URLs.

**Anywhere else.** `npm run build` creates `dist/`, with the values from `.env.local` built in. Any static host can serve that folder.

## Test it

```bash
npm test
```

This checks a worked example, thousands of random schedules in both modes, the AI verdicts, chapter detection, and that TypeScript and Python give the same scores.

By hand:

1. **Try an example**, and switch between Normal days and Exam nights.
2. Set up your own. The questions about you are asked only once.
3. Add two or more subjects. Upload one PDF for each chapter, or a whole book.
4. Say "Hard" to an easy chapter. The AI verdict should stay, and "Why?" explains it.
5. Start the timer on a session, press Done, and finish a chapter with a longer time. Later days should change.
6. Refresh. Everything should still be there.

# Exam Day

A study schedule for all your subjects, built from how hard and how big each chapter really is. An AI model reads your PDFs and decides the difficulty.

- **Normal days:** a weekly timetable that mixes subjects. Each day opens with something hard, then gets easier.
- **Exam nights:** a countdown to each exam, with revision before it.

The AI runs in the browser, so PDFs never leave the device. Students sign in, and their plan is saved in a Postgres database (Supabase). Without a database set up, the app saves in the browser and needs no account.

## Run it

You need [Node.js](https://nodejs.org) 22.12 or newer.

```bash
npm install
```

```bash
npm run dev
```

Open the address it prints, usually http://localhost:5173. Opening `index.html` directly does not work.

## Accounts and database

Without this step the app still works, but saves only in the browser.

1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste all of [`supabase/schema.sql`](supabase/schema.sql), and press **Run**.
3. Copy `.env.example` to `.env.local`. Fill in the project URL and the **publishable** (or `anon`) key. Never use a `secret` or `service_role` key.
4. In **Authentication > URL Configuration**, set the Site URL to your website, and add `http://localhost:5173/**` to the redirect URLs.
5. Restart `npm run dev`. The app now opens with a sign-in page.

**Emails.** Supabase's built-in email is only for testing: it is limited and may only reach members of your project. Before other people use the app, connect your own email service under **Authentication > Emails > SMTP Settings**. For a demo, you can turn off **Confirm email** in the Email sign-in settings instead. Password resets still need working email.

How it is protected and saved:

- **Row level security** in Postgres lets each student read and change only their own row. The key in the website is public by design, and gives no access on its own.
- Each student has one row with the whole plan as JSON. The database numbers every save, so an old copy on one device can't overwrite a newer one.
- `src/lib/saver.ts` groups quick changes into one save and keeps trying when the connection drops.
- Students can delete their account and everything in it from Settings.

## Test it

```bash
npm test
```

This checks the worked example from the plan, thousands of random schedules in both modes, the AI verdicts, chapter detection, and that TypeScript and Python give the same scores.

By hand:

1. **Try an example**, and switch between Normal days and Exam nights.
2. Set up your own. The questions about you are asked only once.
3. Add two or more subjects. Upload one PDF for each chapter, or a whole book.
4. Say "Hard" to an easy chapter. The AI verdict should stay, and "Why?" explains it.
5. Start the timer on a session, press Done, and finish a chapter with a longer time. Later days should change.
6. Refresh. Everything should still be there.

## Put it online

**With GitHub Pages (automatic).** `.github/workflows/deploy.yml` tests, builds and publishes the site after every push to `main`.

1. In the repository, open **Settings > Pages** and set **Source** to **GitHub Actions**.
2. In **Settings > Secrets and variables > Actions > Variables**, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY` (the publishable key).
3. Open **Actions > Publish** and press **Run workflow**.
4. In Supabase, open **Authentication > URL Configuration**. Set the Site URL to the new address, and add the same address to the redirect URLs.

**Anywhere else.** `npm run build` creates `dist/`, with the values from `.env.local` built in. Any static host can serve that folder.

## The machine learning

A MiniLM transformer, fine-tuned to predict how hard a text is and taught by a larger DeBERTa-v3 model. It is compressed to 23 MB and runs in the browser.

![Comparison of methods](ml/results/comparison.png)

| Method | Correlation with teachers | Picks the harder of two texts |
|---|---|---|
| Flesch-Kincaid formula | 0.51 | 69% |
| TF-IDF + ridge regression | 0.75 | 78% |
| **Distilled MiniLM, in the app** | **0.85** | **83%** |
| DeBERTa-v3-small, the teacher | 0.87 | 85% |

Measured on 945 texts from books that were not used in training. The method, the experiments, what did not help, and how to retrain are in [`ml/README.md`](ml/README.md).

## How the AI decides

`judge()` in `src/lib/difficulty.ts` adds up:

1. **Text:** the average transformer score of up to 12 passages against the subject's other chapters, or against a typical textbook when there are fewer than 3.
2. **Calculations:** equation signs and numbers with units, for every 100 words. Real chapters on circuits, machines and aerospace control had 2.8 to 8. A Git manual and an algorithms book had 0 to 1.6. Equations are removed before the text is scored.
3. **The student's opinion:** only enough to tip a chapter that is on the line.

A gap of 0.15 makes a chapter Hard or Easy. The average for one chapter is precise to about 0.07. Chapters with lots of calculations get 1.5 times the study time.

The 0.15 and 1.5, the weights and the reading speeds are choices, not measured facts. Finishing chapters corrects the times: `src/lib/pace.ts` learns each student's pace with Bayesian regression. See [`ml/README.md`](ml/README.md).

## Limits

- The teachers rated general reading texts. No one has rated engineering chapters, so there is no accuracy figure for them.
- It judges the text and the amount of calculation, not how hard the ideas are.
- A typed chapter with no pasted text gets a rough guess.
- It can't read scans, photos or handwriting.
- It works best with English text PDFs, and it doesn't know what will be in the exam.

## Where things are

| File | What it does |
|---|---|
| `src/lib/normal.ts` | The weekly timetable for normal days |
| `src/lib/planner.ts` | The exam plan for one subject |
| `src/lib/schedule.ts` | Shares the days between subjects |
| `src/lib/transformer.ts`, `transformer.worker.ts`, `tokenizer.ts` | Runs the transformer in the background |
| `src/lib/difficulty.ts` | Runs the small first-look model and decides the difficulty |
| `src/lib/time.ts` | Minutes for each chapter |
| `src/lib/pace.ts` | Learns the student's pace |
| `src/lib/explain.ts` | Finds the topics and hardest part, and writes the "Why?" |
| `src/pages/Landing.tsx`, `src/data/reading.ts` | The front page, with real results from one textbook |
| `src/lib/bookText.ts` | Finds chapters in books without bookmarks |
| `src/lib/pdf.ts`, `outline.ts`, `analyse.ts` | Reads PDFs and finds the chapters in a book |
| `src/lib/progress.ts`, `ics.ts`, `storage.ts` | Ticking, calendar file, saving |
| `src/CloudApp.tsx`, `src/lib/cloud.ts`, `saver.ts` | Sign-in and saving to the database |
| `supabase/schema.sql` | The database table and its security rules |
| `src/pages/`, `src/components/` | The screens |
| `ml/examday/` | Trains, compares and exports the transformer |
| `ml/train_transformer_colab.ipynb` | The same, on a free GPU |
| `ml/train.ipynb` | Trains the small first-look model |

## License and credit

Both models are trained on the [CLEAR corpus](https://github.com/scrosseye/CLEAR-Corpus) by Crossley and colleagues, and are shared under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Keep this project non-commercial. The transformer starts from [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2), with [DeBERTa-v3-small](https://huggingface.co/microsoft/deberta-v3-small) as the teacher and extra passages from Wikipedia (CC BY-SA).

# Exam Day

**A study planner that reads your chapters, works out which ones are hard, and builds your week around them.**

A transformer fine-tuned for this project scores each chapter's difficulty. It is compressed to 23 MB and runs in the browser, so PDFs never leave the student's device.

**[Open the app](https://exam-day.basmalamoghazy23.workers.dev/)** · [The machine learning](ml/README.md) · [Setup guide](docs/SETUP.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/week-dark.png">
  <img src="docs/images/week-light.png" alt="A week in Exam Day. Three subjects are mixed across seven days, and each block shows its chapter, difficulty and minutes.">
</picture>

## Results

Tested on 945 texts from books the model never saw in training:

| Method | Correlation with teachers' ratings | Picks the harder of two texts |
|---|---|---|
| Flesch-Kincaid formula | 0.51 | 69% |
| TF-IDF + ridge regression | 0.75 | 78% |
| MiniLM without fine-tuning + ridge | 0.78 | 79% |
| **MiniLM, fine-tuned and distilled (in the app)** | **0.85** | **83%** |
| DeBERTa-v3-small, the larger teacher model | 0.87 | 85% |

- **Fine-tuning made the difference.** Distillation added very little, and two other ideas added nothing. [All experiments](ml/README.md)
- **Compression cost no measurable accuracy:** 90 MB became 23 MB, with the same correlation of 0.85.
- **0.88 is roughly the best possible here,** because the teachers' ratings contain some error of their own.

The ratings are for general reading texts. Accuracy on engineering chapters hasn't been measured yet.

## What it does

<img src="docs/images/phone.png" width="250" align="right" alt="Today's study sessions on a phone, with times, difficulty and a Start button.">

- **Splits a whole book into chapters**, even when the PDF has no bookmarks
- **Decides Easy, Medium or Hard**, and explains why
- **Plans normal weeks:** mixes subjects, starts each day with something hard, and brings chapters back for review
- **Plans exam nights:** puts the closest exam first, and shows what it cut when time is short
- **Learns your pace** from how long chapters really take you
- **Replans by itself** after a missed day or a slow chapter
- **Saves to your account**, so the plan follows you to another device
- **Also has** a study timer, calendar export, and light and dark mode

<br clear="right">

## How it works

```mermaid
flowchart TD
    A[PDF] --> B[Find chapters]
    B --> C[Remove equations, take up to 12 passages]
    C --> D[MiniLM transformer, in the browser]
    B --> E[Count calculations]
    D --> F[Easy, Medium or Hard, and why]
    E --> F
    F --> G[Study time]
    H[Student's pace, Bayesian regression] --> G
    G --> I[Schedule]
    I -- real time per chapter --> H
    I --> J[(Supabase)]
```

1. **Difficulty.** The transformer scores passages spread over the chapter. The app compares the average with the subject's other chapters, and adds the amount of calculation. The student's own opinion can only tip a chapter that is on the line.
2. **"Why?"** The app removes technical terms one at a time and scores the passage again. The terms that lower the score most are named.
3. **Pace.** Bayesian regression learns from the real time for each finished chapter. It works from very little data and gives a range, not only a number.
4. **Schedule.** Rules, not machine learning, because a plan must never use more time than the student has.

## Built with

| Part | Tools |
|---|---|
| Machine learning | PyTorch, Hugging Face Transformers, scikit-learn, ONNX |
| AI in the browser | ONNX Runtime Web, Web Workers, a WordPiece tokenizer written in TypeScript |
| App | React, TypeScript, Vite, PDF.js |
| Accounts and data | Supabase: Postgres with row level security |
| Tests and publishing | Vitest, GitHub Actions, GitHub Pages |

## Run it

You need [Node.js](https://nodejs.org) 22.12 or newer.

```bash
npm install
```

```bash
npm run dev
```

Open the address it prints, usually http://localhost:5173. No account or database is needed: without one, the app saves in the browser. To add accounts or publish your own copy, follow the [setup guide](docs/SETUP.md).

Run the tests with:

```bash
npm test
```

They check thousands of random schedules against the planning rules, chapter detection, saving, and that the browser gives the same scores as Python.

## Limits

- It judges the text and the amount of calculation, not how hard the ideas are.
- For two texts of similar difficulty, it picks the harder one only 61% of the time.
- The pace model has been tested on simulated students, not real ones yet.
- The cut-off between Easy, Medium and Hard and the starting reading speeds are choices, not learned values.
- It can't read scans or handwriting, and works best in English.

<details>
<summary><b>Where things are in the code</b></summary>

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

</details>

## License and credit

Both models are trained on the [CLEAR corpus](https://github.com/scrosseye/CLEAR-Corpus) by Crossley and colleagues, and are shared under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Keep this project non-commercial. The transformer starts from [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2), with [DeBERTa-v3-small](https://huggingface.co/microsoft/deberta-v3-small) as the teacher and extra passages from Wikipedia (CC BY-SA).

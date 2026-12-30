# Predicting how hard a text is

**Task:** regression. Text in, one difficulty score out. **Data:** the CLEAR corpus, 4,724 excerpts of about 170 words with difficulty scores from teachers.

## Method

1. **Split by book.** Texts with the same author and title stay together: 3,307 for training, 472 for validation, 945 for the final test. Epochs were chosen on validation.
2. **Baselines.** A readability formula, TF-IDF with ridge regression, and frozen MiniLM embeddings with ridge regression.
3. **Fine-tuning.** MiniLM (23M parameters) and DeBERTa-v3-small (141M) with mean pooling and a linear layer. AdamW, warm-up, and lower learning rates for lower layers.
4. **Distillation.** DeBERTa scored the training texts and 2,753 unrated Wikipedia passages, mostly technical. MiniLM then trained on those scores mixed with the teachers' ratings.
5. **Compression.** ONNX with int8 weights: 90 MB to 23 MB.
6. **In the browser.** ONNX Runtime Web in a background worker, with a WordPiece tokenizer written in TypeScript and tested against Hugging Face's.

## Results

| Method | Val r | Test r (95% interval) | RMSE, calibrated | Harder of two | Technical pairs |
|---|---|---|---|---|---|
| Flesch-Kincaid formula | 0.572 | 0.509 (0.456 to 0.559) |  | 69.3% |  |
| TF-IDF + ridge (old model) | 0.783 | 0.746 (0.719 to 0.773) | 0.69 | 77.5% | 91% |
| MiniLM embeddings, frozen + ridge | 0.782 | 0.779 (0.757 to 0.802) | 0.65 | 79.3% | 89% |
| MiniLM, fine-tuned | 0.867 | 0.846 (0.830 to 0.863) | 0.55 | 82.8% | 95% |
| MiniLM + ranking loss | 0.867 | 0.846 (0.830 to 0.863) | 0.55 | 82.7% | 95% |
| MiniLM + label-noise weights | 0.868 | 0.846 (0.830 to 0.863) | 0.55 | 82.8% | 95% |
| DeBERTa-v3-small, fine-tuned | 0.881 | 0.873 (0.860 to 0.886) | 0.50 | 84.5% | 95% |
| MiniLM, distilled (in the app) | 0.868 | 0.851 (0.836 to 0.867) | 0.54 | 83.0% | 92% |

![Predictions against teachers' ratings](results/scatter.png)

- **Val r, Test r:** correlation with the teachers' scores.
- **RMSE, calibrated:** typical error after a straight-line correction fitted on validation.
- **Harder of two:** how often the harder of two test texts is picked.
- **Technical pairs:** 105 technical or science topics that have both a Simple English and a full Wikipedia article. This is how often the full one scores harder. Nobody rated these, so it is only an indirect check.

## What the experiments show

- **Fine-tuning is what matters.** It took MiniLM from 0.779 with frozen embeddings to 0.847, the mean of 3 seeds with a spread of 0.002.
- **Distillation helped very little.** 0.851 against 0.846 with the same seed. The 95% interval of the gain (-0.000 to 0.011) touches zero, and it ran with one seed. On the technical pairs it scored 92% against 95%, which is within the noise.
- **The ranking loss and the label-noise weights did not help.** Both gave 0.847, the same as plain training.
- **Compression cost nothing measurable.** 0.851 before and after, and 0.851 in the browser runtime on all 945 texts.
- **There is little room left.** The teachers' scores have their own error, which puts a rough ceiling of 0.88 on any model's correlation here.
- **The raw scores of the distilled model sit about 0.5 too low** on the test texts. The app only compares chapters, so this does not change the order.

## Explaining the verdict

`src/lib/explain.ts` finds a chapter's repeated technical terms, then asks the transformer what made the hardest passage hard. It removes one term at a time and scores the passage again (occlusion). The terms that lower the score most are named. This shows what the model reacted to, not what a student will struggle with.

## Learning each student's pace

`src/lib/pace.ts` is a second, separate model: Bayesian regression on log(real time / expected time), with a part for the student, the subject and the difficulty. It weighs 12 settings for noise and spread by how well they explain the data, trusts recent chapters more, and gives a range that should hold 80% of chapters. The solution is exact, so it needs no GPU and no training run.

There is no data from real students yet. These are 400 **simulated** students for each row, with outliers and gradual speed-up. The numbers are the typical error in the predicted time after 8 or more finished chapters:

| Simulated students | No learning | Simple average (old) | Bayesian | Inside the 80% range |
|---|---|---|---|---|
| As expected | 56% | 39% | **34%** | 80% |
| Very different from each other | 88% | 52% | **38%** | 70% |
| All alike | 37% | 35% | **31%** | 83% |
| Unpredictable | 67% | 56% | **50%** | 74% |

The last column covers all 24 chapters. The range is a little too narrow for unusual students. The error stays large partly because the simulation includes random variation that nothing can predict.

## Limits

- The ratings are for general reading texts. There are no teacher ratings for engineering chapters, so accuracy there is unknown.
- Difficult ideas in simple words look easy to the model.

## Run it again

The easy way is `train_transformer_colab.ipynb` in Google Colab with a T4 GPU, about an hour. On your own computer:

```bash
pip install -r requirements.txt
```

```bash
python -m examday.run && python -m examday.export && python -m examday.report
```

Finished stages are kept in `results/`. Delete that folder to start over. Then run `npm test` in the project folder.

`train.ipynb` trains the small TF-IDF model, which gives the app its instant first look.

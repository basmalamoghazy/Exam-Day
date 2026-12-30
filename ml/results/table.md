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

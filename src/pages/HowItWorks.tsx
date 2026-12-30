export default function HowItWorks({ account }: { account: boolean }) {
  return (
    <article className="narrow">
      <h1>How it works</h1>
      <h2>The AI decides what is hard</h2>
      <p>A transformer, the kind of network behind modern language AI, reads up to 12 passages from each chapter and scores how hard they are. It was fine-tuned on short texts rated by teachers, and it also learned from a larger model that had scored technical articles. On books it had never seen, it picked the harder of two texts 83% of the time, and 99% when the gap was clear.</p>
      <p>A much smaller model gives a first look straight away. The transformer then replaces it, usually within seconds. Until then, the verdict says “First look”.</p>
      <p>The app also counts equations and numbers with units. The verdict comes from both, compared with your other chapters in the subject. Your own opinion is a small hint: it can tip a chapter that is on the line, and nothing more.</p>
      <p>“Why?” is built from what the AI measured. To find what makes a passage hard, it takes out one technical term at a time and checks how much the score drops. When there is too little text, such as short slides, it tells you it is not sure.</p>
      <p>A typed chapter has no text to read, so its verdict is a rough guess. Paste a page or two and the AI can judge it.</p>

      <p>In a whole book, the app looks for chapters in the bookmarks, the chapter headings, the section numbers and the contents page. You can correct the pages, or type them yourself.</p>

      <h2>Normal days</h2>
      <ul>
        <li>Subjects share the week by how much work they have left. Big and hard subjects get more, and a close exam counts for more.</li>
        <li>Each day mixes subjects. It opens with something hard while you're fresh, then gets easier.</li>
        <li>Harder chapters get longer blocks. Nothing runs over 50 minutes without a break.</li>
        <li>Hard chapters come back for a short review after 1 day and after 7. Medium ones come back after 7.</li>
      </ul>

      <h2>Exam nights</h2>
      <ul>
        <li>The closest exam comes first, and the last day is for revision.</li>
        <li>If time is short, second revisions go first, then the least important chapters become skim only. You're told about every change.</li>
        <li>Exams that compete for the same days are cut by the same share.</li>
      </ul>

      <h2>Time</h2>
      <p>The app starts from 120, 90 and 60 words a minute for easy, medium and hard chapters, and adds half again when there are lots of calculations. <b>These are reasonable guesses, not measured facts.</b> When you finish a chapter, the app compares the real time with its guess and learns.</p>
      <p>It learns your pace for each subject and for easy, medium and hard chapters. One odd chapter changes little, many chapters change a lot, and recent ones count more. After two finished chapters you also see a likely range. The timer makes this more exact.</p>

      <h2>What it can't do</h2>
      <ul>
        <li>The teachers rated general reading texts, not engineering chapters, so nobody has measured how accurate the verdicts are for your subject.</li>
        <li>It judges the text and the amount of calculation, not how hard the ideas are.</li>
        <li>It doesn't know what will be in the exam.</li>
        <li>It works best with English PDFs. It can't read scans, photos or handwriting.</li>
      </ul>

      <h2>Your files stay with you</h2>
      <p>PDFs and the AI both stay inside your browser, and no PDF is uploaded. Names, page counts, scores, the topics it found and your ticks {account ? "are saved to your account. Other students can't see them, but whoever runs this site can" : "are saved on this device only"}.</p>

      <h2>Credit</h2>
      <p>The models were trained on the <a href="https://github.com/scrosseye/CLEAR-Corpus">CLEAR corpus</a> by Crossley and colleagues, and are shared under the same license, <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/">CC BY-NC-SA 4.0</a>. The transformer starts from <a href="https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2">all-MiniLM-L6-v2</a> and was taught by <a href="https://huggingface.co/microsoft/deberta-v3-small">DeBERTa-v3-small</a>, with extra passages from Wikipedia. This is a non-commercial project.</p>
    </article>
  );
}

import { categories } from './question-suggestions.js';

const counts = [5, 10, 15, 20];
const letters = ['A', 'B', 'C', 'D'];

export function createQuizEditor(onBack, onSave) {
  const main = document.createElement('main');
  main.id = 'main';
  main.className = 'quiz-editor layout-width';
  main.tabIndex = -1;
  main.innerHTML = `
    <button class="quiz-button quiz-button--light" type="button" data-back>Geri dön</button>
    <section class="quiz-panel" data-count>
      <span class="quiz-emblem" aria-hidden="true">?</span>
      <h1 tabindex="-1">Kaç soru hazırlamak istersin?</h1>
      <p>Arkadaşlarına soracağın soru sayısını seç ve kendi testini hazırlamaya başla.</p>
      <form novalidate>
        <fieldset class="quiz-counts" aria-label="Soru sayısı">
          ${counts.map(count => `<label><input type="radio" name="count" value="${count}"><strong>${count}</strong><span>soru</span></label>`).join('')}
        </fieldset>
        <p class="quiz-error" role="alert"></p>
        <button class="quiz-button" type="submit">Devam et</button>
      </form>
    </section>
    <section class="quiz-panel" data-edit hidden>
      <div class="cat-editor-heading">
        <h1 tabindex="-1">Testini oluştur</h1>
        <div data-cat-editor-slot hidden></div>
      </div>
      <p class="quiz-position" id="quiz-position"></p>
      <progress aria-labelledby="quiz-position"></progress>
      <form novalidate>
        <div class="quiz-form-heading">
          <label for="quiz-question">Sorunu yaz</label>
          <button class="quiz-button quiz-button--suggest" type="button" aria-haspopup="dialog" data-suggest>✨ Soru önerisi al</button>
        </div>
        <textarea id="quiz-question" rows="3" maxlength="180" placeholder="Örneğin: En sevdiğim yemek hangisi?"></textarea>
        <fieldset class="quiz-answers">
          <legend>Doğru cevap hangisi?</legend>
          <p>Örnek seçenekleri değiştirebilir veya kendi cevaplarını yazabilirsin. Doğru cevabı seçmeyi unutma.</p>
          ${letters.map((letter, index) => `<div class="quiz-answer">
            <label for="quiz-option-${letter}">${letter}<span class="quiz-sr-only"> seçeneği</span></label>
            <input type="text" id="quiz-option-${letter}" maxlength="80" placeholder="Cevap yaz">
            <input type="radio" name="correct" value="${index}" aria-label="${letter} seçeneğini doğru cevap olarak işaretle">
          </div>`).join('')}
        </fieldset>
        <p class="quiz-error" id="quiz-question-error" role="alert"></p>
        <div class="quiz-actions">
          <button class="quiz-button quiz-button--light" type="button" data-previous>Önceki soru</button>
          <button class="quiz-button" type="submit" data-next></button>
        </div>
      </form>
    </section>
    <section class="quiz-panel" data-complete hidden>
      <span class="quiz-emblem" aria-hidden="true">✓</span>
      <h1 tabindex="-1">Harika! Sorularını hazırladın. 🎉</h1>
      <p>Testi kaydet ve arkadaşların için bir paylaşım bağlantısı oluştur.</p>
      <p class="quiz-error" role="alert" data-save-error></p>
      <button class="quiz-button" type="button" data-save>Testi kaydet</button>
      <button class="quiz-button quiz-button--light" type="button" data-resume>Soruları düzenle</button>
    </section>
    <p class="quiz-note">Ana ekrana dönüp taslağına devam edebilirsin. Sayfayı yenilersen, tarayıcı sekmesini kapatırsan veya çıkış yaparsan taslağın silinir.</p>
    <dialog class="quiz-dialog" aria-labelledby="quiz-suggestions-title">
      <button class="quiz-button quiz-button--light quiz-close" type="button" aria-label="Önerileri kapat">×</button>
      <h2 id="quiz-suggestions-title" tabindex="-1"></h2>
      <div class="quiz-dialog-content"></div>
    </dialog>`;

  const find = selector => main.querySelector(selector);
  const screens = ['count', 'edit', 'complete'].map(name => find(`[data-${name}]`));
  const [countScreen, editScreen, completeScreen] = screens;
  const question = find('#quiz-question');
  const answers = [...main.querySelectorAll('.quiz-answer input[type="text"]')];
  const correct = [...main.querySelectorAll('[name="correct"]')];
  const error = find('#quiz-question-error');
  const dialog = find('dialog');
  const suggest = find('[data-suggest]');
  let questions = [];
  let index = 0;
  let requestId;

  function show(screen) {
    for (const panel of screens) panel.hidden = panel !== screen;
    screen.querySelector('h1').focus();
  }

  function clearError() {
    error.textContent = '';
    for (const field of [question, ...answers, ...correct]) {
      field.removeAttribute('aria-invalid');
      field.removeAttribute('aria-describedby');
    }
  }

  function save() {
    questions[index] = {
      text: question.value,
      options: answers.map(input => input.value),
      correct: correct.findIndex(input => input.checked),
    };
  }

  function edit(at) {
    index = at;
    const draft = questions[index];
    question.value = draft.text;
    answers.forEach((input, slot) => { input.value = draft.options[slot]; });
    correct.forEach((input, slot) => { input.checked = slot === draft.correct; });
    find('#quiz-position').textContent = `Soru ${index + 1} / ${questions.length}`;
    const progress = find('progress');
    progress.max = questions.length;
    progress.value = index + 1;
    find('[data-previous]').disabled = index === 0;
    find('[data-next]').textContent = index === questions.length - 1 ? 'Soruları tamamla' : 'Sonraki soru';
    clearError();
    show(editScreen);
  }

  function validate(draft) {
    if (!draft.text.trim()) return [question, 'Lütfen sorunu yaz.'];
    const empty = draft.options.findIndex(value => !value.trim());
    if (empty >= 0) return [answers[empty], `Lütfen ${letters[empty]} seçeneğini doldur.`];
    if (draft.correct < 0) return [correct[0], 'Lütfen doğru cevabı seç.'];
    return null;
  }

  function report(issue, at = index) {
    if (at !== index) edit(at);
    const [field, message] = issue;
    error.textContent = `${index + 1}. soru · ${message}`;
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-describedby', error.id);
    field.focus();
  }

  countScreen.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    const total = Number(new FormData(event.currentTarget).get('count'));
    const warning = countScreen.querySelector('.quiz-error');
    if (!counts.includes(total)) {
      warning.textContent = 'Başlamak için bir soru sayısı seç.';
      countScreen.querySelector('input').focus();
      return;
    }
    warning.textContent = '';
    questions = Array.from({ length: total }, () => ({ text: '', options: ['', '', '', ''], correct: -1 }));
    edit(0);
  });
  countScreen.addEventListener('change', () => { countScreen.querySelector('.quiz-error').textContent = ''; });

  editScreen.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    save();
    if (index === questions.length - 1) {
      const incomplete = questions.findIndex(draft => validate(draft));
      if (incomplete >= 0) report(validate(questions[incomplete]), incomplete);
      else show(completeScreen);
      return;
    }
    const issue = validate(questions[index]);
    if (issue) report(issue);
    else edit(index + 1);
  });
  editScreen.addEventListener('input', clearError);
  find('[data-previous]').addEventListener('click', () => {
    save();
    edit(index - 1);
  });
  find('[data-resume]').addEventListener('click', () => edit(index));
  const saveButton = find('[data-save]');
  saveButton.addEventListener('click', async () => {
    saveButton.disabled = true;
    find('[data-resume]').disabled = true;
    saveButton.textContent = 'Kaydediliyor…';
    const status = find('[data-save-error]');
    status.textContent = '';
    try {
      requestId ??= crypto.randomUUID();
      await onSave(questions, requestId);
    } catch (error) {
      status.textContent = error.message;
    } finally {
      saveButton.disabled = false;
      find('[data-resume]').disabled = false;
      saveButton.textContent = 'Testi kaydet';
    }
  });
  find('[data-back]').addEventListener('click', () => {
    if (!editScreen.hidden) save();
    onBack();
  });

  const dialogTitle = find('#quiz-suggestions-title');
  const dialogContent = find('.quiz-dialog-content');

  function dialogButton(label, action, className = 'quiz-button quiz-button--light') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = label;
    button.addEventListener('click', action);
    return button;
  }

  function showCategories() {
    dialogTitle.textContent = 'Bir kategori seç';
    dialogContent.className = 'quiz-dialog-content quiz-categories';
    dialogContent.replaceChildren(...categories.map(category =>
      dialogButton(`${category[0]} ${category[1]}`, () => showSuggestions(category))));
    dialogTitle.focus();
  }

  function showSuggestions(category) {
    dialogTitle.textContent = category[1];
    dialogContent.className = 'quiz-dialog-content';
    dialogContent.replaceChildren(...category[2].map(suggestion =>
      dialogButton(suggestion[0], () => chooseSuggestion(suggestion, category))), dialogButton('Kategorilere dön', showCategories));
    dialogTitle.focus();
  }

  function chooseSuggestion([text, options], category) {
    function apply() {
      question.value = text;
      answers.forEach((input, index) => { input.value = options[index]; });
      correct.forEach(input => { input.checked = false; });
      clearError();
      dialog.close('applied');
    }
    const hasDraft = question.value !== '' || answers.some(input => input.value !== '') ||
      correct.some(input => input.checked);
    if (!hasDraft) {
      apply();
      return;
    }
    dialogTitle.textContent = 'Öneriyi uygula mı?';
    const message = document.createElement('p');
    message.textContent = 'Bu öneriyi seçersen mevcut soru ve cevap seçeneklerin değiştirilecek. Devam etmek istiyor musun?';
    dialogContent.replaceChildren(message, dialogButton('Vazgeç', () => showSuggestions(category)),
      dialogButton('Öneriyi uygula', apply, 'quiz-button'));
    dialogTitle.focus();
  }

  suggest.addEventListener('click', () => {
    dialog.returnValue = '';
    showCategories();
    dialog.showModal();
    dialogTitle.focus();
  });
  find('.quiz-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => (dialog.returnValue === 'applied' ? question : suggest).focus());
  return main;
}

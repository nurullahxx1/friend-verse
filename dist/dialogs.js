const providers = new Map([
  ['google', 'Google'],
  ['email', 'E-posta'],
  ['phone', 'Telefon'],
]);

export function mountAuthDialog(onGuestContinue) {
  const dialog = document.createElement('dialog');
  dialog.className = 'auth-dialog';
  dialog.innerHTML = `
    <div class="auth-dialog__surface">
      <button type="button" class="auth-dialog__close" aria-label="Pencereyi kapat">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
          stroke-linecap="round" aria-hidden="true">
          <path d="m6 6 12 12M18 6 6 18"/>
        </svg>
      </button>
      <div class="auth-dialog__emblem" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
          stroke-linejoin="round">
          <path d="M12 2.8c.8 5.1 3.7 8 8.8 9.2-5.1 1.1-8 4-8.8 9.2-.9-5.2-3.8-8.1-8.8-9.2 5-1.2 7.9-4.1 8.8-9.2Z"/>
        </svg>
      </div>
      <section class="auth-dialog__section" data-method-view hidden>
        <h2 id="auth-method-title" tabindex="-1"></h2>
        <p id="auth-method-description">Bu giriş yöntemi yakında kullanılabilecek. Bu sırada misafir olarak devam edebilirsin.</p>
        <button type="button" class="auth-dialog__submit" data-guest-switch>Misafir olarak devam et</button>
      </section>
      <section class="auth-dialog__section" data-guest-view hidden>
        <h2 id="auth-guest-title">Tanışalım mı? 👋</h2>
        <p id="auth-guest-description">Sana nasıl seslenelim? İstersen bu adımı atlayabilirsin.</p>
        <form class="auth-dialog__form" autocomplete="off">
          <label for="guest-display-name">Görünen ad <span>(isteğe bağlı)</span></label>
          <input id="guest-display-name" name="displayName" type="text" maxlength="24"
            placeholder="Adın veya takma adın" aria-describedby="guest-display-note" />
          <button type="submit" class="auth-dialog__submit">Devam et</button>
          <p id="guest-display-note" class="auth-dialog__note">Odaya katıldığında takma adın diğer oyunculara görünür. Aynı sekmede aynı adla geri dönebilirsin.</p>
        </form>
      </section>
    </div>
  `;
  document.body.append(dialog);

  const methodView = dialog.querySelector('[data-method-view]');
  const guestView = dialog.querySelector('[data-guest-view]');
  const methodTitle = dialog.querySelector('#auth-method-title');
  const form = dialog.querySelector('form');
  const nameField = dialog.querySelector('#guest-display-name');
  let opener;

  function show(view, focusTarget) {
    const isGuest = view === 'guest';
    methodView.hidden = isGuest;
    guestView.hidden = !isGuest;
    dialog.dataset.view = view;
    dialog.setAttribute('aria-labelledby', `auth-${view}-title`);
    dialog.setAttribute('aria-describedby', `auth-${view}-description`);

    if (!dialog.open) {
      opener = document.activeElement;
      dialog.showModal();
    }

    focusTarget.focus();
  }

  function openGuest() {
    form.reset();
    show('guest', nameField);
  }

  function openMethod(method) {
    const provider = providers.get(method);
    if (!provider) return;

    methodTitle.textContent = `${provider} ile devam et`;
    show('method', methodTitle);
  }

  function close() {
    dialog.close();
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    opener = undefined;
    form.reset();
  }

  dialog.querySelector('.auth-dialog__close').addEventListener('click', close);
  dialog.querySelector('[data-guest-switch]').addEventListener('click', openGuest);
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    close();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const displayName = nameField.value.trim();
    close();
    onGuestContinue(displayName);
  });

  return { openMethod, openGuest };
}

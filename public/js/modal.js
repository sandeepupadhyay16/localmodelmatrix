/**
 * LocalModelMatrix - Centered Glassmorphic Modal & Dialog System
 * Replaces native alert/confirm popups with responsive, theme-aware dialogs.
 */

let modalContainer = null;

function ensureModalContainer() {
  if (!modalContainer) {
    modalContainer = document.getElementById('appModalRoot');
    if (!modalContainer) {
      modalContainer = document.createElement('div');
      modalContainer.id = 'appModalRoot';
      document.body.appendChild(modalContainer);
    }
  }
  return modalContainer;
}

/**
 * Show a centered confirmation dialog
 * @returns {Promise<boolean>} Resolves to true on confirm, false on cancel/close
 */
export function showConfirm(titleOrOptions = 'Confirmation Required', message = '', confirmText = 'Confirm', isDanger = false) {
  return new Promise((resolve) => {
    let title = 'Confirmation Required';
    let msg = 'Are you sure you want to proceed?';
    let icon = 'help-circle';
    let cText = 'Confirm';
    let cancelText = 'Cancel';
    let confirmType = 'primary'; // 'primary' | 'danger' | 'warning'

    if (typeof titleOrOptions === 'object' && titleOrOptions !== null) {
      title = titleOrOptions.title || title;
      msg = titleOrOptions.message || msg;
      icon = titleOrOptions.icon || (titleOrOptions.isDanger ? 'alert-triangle' : icon);
      cText = titleOrOptions.confirmText || cText;
      cancelText = titleOrOptions.cancelText || cancelText;
      confirmType = titleOrOptions.isDanger ? 'danger' : (titleOrOptions.confirmType || 'primary');
    } else {
      title = titleOrOptions;
      msg = message || msg;
      cText = confirmText || cText;
      confirmType = isDanger ? 'danger' : 'primary';
      icon = isDanger ? 'alert-triangle' : icon;
    }

    const root = ensureModalContainer();

    const iconColor = confirmType === 'danger' ? '#f87171' : (confirmType === 'warning' ? '#fbbf24' : '#38bdf8');
    const iconBg = confirmType === 'danger' ? 'rgba(248, 113, 113, 0.15)' : (confirmType === 'warning' ? 'rgba(251, 191, 36, 0.15)' : 'rgba(56, 189, 248, 0.15)');
    const btnClass = confirmType === 'danger' ? 'btn btn-danger' : 'btn btn-primary';

    const overlay = document.createElement('div');
    overlay.className = 'app-dialog-overlay';
    const msgText = typeof msg === 'string' ? msg : String(msg || '');
    overlay.innerHTML = `
      <div class="app-dialog-box" role="dialog" aria-modal="true">
        <div class="app-dialog-header">
          <div class="app-dialog-icon" style="background: ${iconBg}; color: ${iconColor};">
            <i data-lucide="${icon}" style="width: 22px; height: 22px;"></i>
          </div>
          <div style="flex: 1;">
            <h3 class="app-dialog-title">${title}</h3>
            <div class="app-dialog-message">${msgText.replace(/\n/g, '<br>')}</div>
          </div>
        </div>
        <div class="app-dialog-actions">
          <button type="button" class="btn btn-secondary btn-dialog-cancel">${cancelText}</button>
          <button type="button" class="${btnClass} btn-dialog-confirm">${cText}</button>
        </div>
      </div>
    `;

    root.appendChild(overlay);
    if (window.lucide) window.lucide.createIcons();

    const cleanup = (result) => {
      overlay.classList.add('closing');
      setTimeout(() => {
        if (overlay.parentElement) overlay.parentElement.removeChild(overlay);
        resolve(result);
      }, 150);
    };

    overlay.querySelector('.btn-dialog-confirm').addEventListener('click', () => cleanup(true));
    overlay.querySelector('.btn-dialog-cancel').addEventListener('click', () => cleanup(false));
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) cleanup(false);
    });

    const keyHandler = (e) => {
      if (e.key === 'Escape') {
        document.removeEventListener('keydown', keyHandler);
        cleanup(false);
      }
    };
    document.addEventListener('keydown', keyHandler);
  });
}

/**
 * Show a centered alert dialog
 * @returns {Promise<void>}
 */
export function showAlert(titleOrOptions = 'Notification', message = '', type = 'info') {
  return new Promise((resolve) => {
    let title = 'Notification';
    let msg = '';
    let icon = 'info';
    let confirmText = 'OK';
    let alertType = 'info';

    if (typeof titleOrOptions === 'object' && titleOrOptions !== null) {
      title = titleOrOptions.title || title;
      msg = titleOrOptions.message || '';
      icon = titleOrOptions.icon || 'info';
      confirmText = titleOrOptions.confirmText || 'OK';
      alertType = titleOrOptions.type || 'info';
    } else {
      title = titleOrOptions;
      msg = message || '';
      alertType = type || 'info';
    }

    const root = ensureModalContainer();

    const iconMap = {
      success: { icon: 'check-circle', color: '#34d399', bg: 'rgba(52, 211, 153, 0.15)' },
      error: { icon: 'alert-triangle', color: '#f87171', bg: 'rgba(248, 113, 113, 0.15)' },
      warning: { icon: 'alert-circle', color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.15)' },
      info: { icon: 'info', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.15)' }
    };

    const config = iconMap[alertType] || iconMap.info;
    const finalIcon = icon !== 'info' ? icon : config.icon;

    const overlay = document.createElement('div');
    overlay.className = 'app-dialog-overlay';
    const msgText = typeof msg === 'string' ? msg : String(msg || '');
    overlay.innerHTML = `
      <div class="app-dialog-box" role="dialog" aria-modal="true">
        <div class="app-dialog-header">
          <div class="app-dialog-icon" style="background: ${config.bg}; color: ${config.color};">
            <i data-lucide="${finalIcon}" style="width: 22px; height: 22px;"></i>
          </div>
          <div style="flex: 1;">
            <h3 class="app-dialog-title">${title}</h3>
            <div class="app-dialog-message">${msgText.replace(/\n/g, '<br>')}</div>
          </div>
        </div>
        <div class="app-dialog-actions">
          <button type="button" class="btn btn-primary btn-dialog-confirm" style="min-width: 90px;">${confirmText}</button>
        </div>
      </div>
    `;

    root.appendChild(overlay);
    if (window.lucide) window.lucide.createIcons();

    const cleanup = () => {
      overlay.classList.add('closing');
      setTimeout(() => {
        if (overlay.parentElement) overlay.parentElement.removeChild(overlay);
        resolve();
      }, 150);
    };

    overlay.querySelector('.btn-dialog-confirm').addEventListener('click', cleanup);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) cleanup();
    });

    const keyHandler = (e) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        document.removeEventListener('keydown', keyHandler);
        cleanup();
      }
    };
    document.addEventListener('keydown', keyHandler);
  });
}

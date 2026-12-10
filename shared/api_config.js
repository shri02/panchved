/**
 * Ocayur Doctor Portal - Shared API Configuration & Session Utilities
 */

(function () {
  const subfolders = ['dashboard', 'patients', 'appointments', 'packages', 'courses', 'profile', 'shared'];
  const isInSubfolder = subfolders.some(folder => window.location.pathname.includes('/' + folder + '/'));

  // Configure Base API path relative to current location
  window.API_BASE_URL = window.API_BASE_URL || (isInSubfolder ? '../api' : 'api');

  // Helper to build API endpoint URLs
  window.getApiPath = function (endpoint) {
    const cleanEndpoint = endpoint.replace(/^\/?(api\/)?/, '');
    return `${window.API_BASE_URL}/${cleanEndpoint}`;
  };

  // Helper to resolve asset URLs
  window.getAssetPath = function (assetPath) {
    if (!assetPath) return '';
    if (assetPath.startsWith('http://') || assetPath.startsWith('https://') || assetPath.startsWith('//') || assetPath.startsWith('data:')) {
      return assetPath;
    }
    const cleanPath = assetPath.replace(/^\/?(\.\.\/)?(assets\/)?/, '');
    return isInSubfolder ? `../assets/${cleanPath}` : `assets/${cleanPath}`;
  };

  // Global Doctor Portal Auth Helper
  window.OcayurAuth = {
    getDoctor: function () {
      try {
        const d = localStorage.getItem('ocayur_doctor') || localStorage.getItem('panchved_doctor');
        return d ? JSON.parse(d) : null;
      } catch (e) {
        return null;
      }
    },
    getUser: function () {
      try {
        const u = localStorage.getItem('ocayur_user') || localStorage.getItem('panchved_user');
        if (!u) return null;
        const parsed = JSON.parse(u);
        const role = (parsed && parsed.role ? String(parsed.role).toLowerCase() : '');
        if (role === 'admin' || role === 'super admin' || role === 'patient') {
          return null;
        }
        return parsed;
      } catch (e) {
        return null;
      }
    },
    isLoggedIn: function () {
      const doc = this.getDoctor();
      if (doc) return true;
      const u = this.getUser();
      return !!(u && (String(u.role).toLowerCase() === 'doctor' || u.doctorid));
    },
    logout: async function () {
      try {
        await fetch(window.getApiPath('logout.php'), { method: 'POST' });
      } catch (_) {}
      localStorage.removeItem('panchved_doctor_logged_in');
      localStorage.removeItem('panchved_doctor_remember_me');
      localStorage.removeItem('ocayur_doctor_login_at');
      localStorage.removeItem('ocayur_doctor');
      localStorage.removeItem('panchved_doctor');
      localStorage.removeItem('ocayur_user');
      localStorage.removeItem('panchved_user');
      sessionStorage.clear();
      window.location.href = (isInSubfolder ? '../index.html' : 'index.html') + '#logout';
    },
    showLogoutModal: function () {
      let modalOverlay = document.getElementById('logoutModalOverlay');
      if (!modalOverlay) {
        modalOverlay = document.createElement('div');
        modalOverlay.className = 'logout-modal-overlay';
        modalOverlay.id = 'logoutModalOverlay';
        modalOverlay.setAttribute('aria-hidden', 'true');
        modalOverlay.innerHTML = `
          <div class="logout-modal-dialog" id="logoutModal" role="dialog" aria-modal="true" aria-labelledby="logoutModalTitle">
            <div class="logout-modal-header">
              <div class="logout-modal-icon-wrap" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                  <polyline points="16 17 21 12 16 7"></polyline>
                  <line x1="21" y1="12" x2="9" y2="12"></line>
                </svg>
              </div>
              <div class="logout-modal-heading-text">
                <h3 class="logout-modal-title" id="logoutModalTitle">Log Out</h3>
                <p class="logout-modal-subtitle">Are you sure you want to log out?</p>
              </div>
              <button type="button" class="logout-modal-close-btn" id="logoutModalCloseBtn" aria-label="Close modal">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>
            </div>
            <div class="logout-modal-body">
              <p class="logout-modal-message">You will need to enter your phone number and password to sign back in to your doctor dashboard.</p>
            </div>
            <div class="logout-modal-footer">
              <button type="button" class="btn-logout-cancel" id="logoutCancelBtn">Cancel</button>
              <button type="button" class="btn-logout-confirm" id="logoutConfirmBtn">Log Out</button>
            </div>
          </div>
        `;
        document.body.appendChild(modalOverlay);

        const closeBtn = modalOverlay.querySelector('#logoutModalCloseBtn');
        const cancelBtn = modalOverlay.querySelector('#logoutCancelBtn');
        const confirmBtn = modalOverlay.querySelector('#logoutConfirmBtn');

        const closeModal = () => {
          modalOverlay.classList.remove('active');
          modalOverlay.setAttribute('aria-hidden', 'true');
        };

        if (closeBtn) closeBtn.addEventListener('click', closeModal);
        if (cancelBtn) cancelBtn.addEventListener('click', closeModal);
        modalOverlay.addEventListener('click', (e) => {
          if (e.target === modalOverlay) closeModal();
        });
        document.addEventListener('keydown', (e) => {
          if (e.key === 'Escape' && modalOverlay.classList.contains('active')) {
            closeModal();
          }
        });

        if (confirmBtn) {
          confirmBtn.addEventListener('click', () => {
            confirmBtn.disabled = true;
            confirmBtn.textContent = 'Logging out...';
            window.OcayurAuth.logout();
          });
        }
      }

      modalOverlay.classList.add('active');
      modalOverlay.setAttribute('aria-hidden', 'false');
    },
    updateUI: function () {
      const doctor = this.getDoctor() || this.getUser();
      if (!doctor) return;

      const name = doctor.full_name || doctor.name || 'Doctor';
      const role = doctor.expertise || doctor.area || doctor.role || 'Doctor';

      document.querySelectorAll('.doctor-name, #headerDoctorName').forEach(el => {
        el.textContent = name;
      });
      document.querySelectorAll('.doctor-role, #headerDoctorRole').forEach(el => {
        el.textContent = role;
      });
    }
  };

  // Backwards compatibility alias
  window.PanchvedAuth = window.OcayurAuth;

  // Wire up auth guard + 1-hour doctor session timeout + logout handlers globally
  document.addEventListener('DOMContentLoaded', () => {
    const DOCTOR_SESSION_MAX_MS = 60 * 60 * 1000; // 1 hour
    const isPortalSubpage = isInSubfolder && !window.location.pathname.includes('terms-and-conditions.html');

    const enforceDoctorSessionTimeout = () => {
      if (!isPortalSubpage || !window.OcayurAuth.isLoggedIn()) return false;
      const rawLoginAt = Number(localStorage.getItem('ocayur_doctor_login_at') || '0');
      if (!rawLoginAt) {
        localStorage.setItem('ocayur_doctor_login_at', String(Date.now()));
        return false;
      }
      if ((Date.now() - rawLoginAt) >= DOCTOR_SESSION_MAX_MS) {
        window.OcayurAuth.logout();
        return true;
      }
      return false;
    };

    if (enforceDoctorSessionTimeout()) return;

    if (isPortalSubpage && window.OcayurAuth.isLoggedIn()) {
      const rawLoginAt = Number(localStorage.getItem('ocayur_doctor_login_at') || String(Date.now()));
      const remainingMs = Math.max(0, DOCTOR_SESSION_MAX_MS - (Date.now() - rawLoginAt));
      setTimeout(() => enforceDoctorSessionTimeout(), remainingMs + 100);
      setInterval(() => enforceDoctorSessionTimeout(), 30000);
    }

    if (isPortalSubpage && !window.OcayurAuth.isLoggedIn()) {
      fetch(window.getApiPath('session_check.php'), {
        method: 'GET',
        headers: { 'Accept': 'application/json' }
      })
        .then(res => (res.ok ? res.json().catch(() => null) : null))
        .then(data => {
          if (data && data.success && data.logged_in && data.doctor) {
            localStorage.setItem('ocayur_doctor', JSON.stringify(data.doctor));
            localStorage.setItem('panchved_doctor', JSON.stringify(data.doctor));
            if (!localStorage.getItem('ocayur_doctor_login_at')) {
              localStorage.setItem('ocayur_doctor_login_at', String(Date.now()));
            }
            window.OcayurAuth.updateUI();
          } else {
            window.location.replace('../index.html#logout');
          }
        })
        .catch(() => {
          window.location.replace('../index.html#logout');
        });
    }

    window.OcayurAuth.updateUI();

    const logoutBtns = document.querySelectorAll('.logout-btn, #logoutBtn');
    logoutBtns.forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        window.OcayurAuth.showLogoutModal();
      });
    });

    if (window.OcayurFormGuard) {
      window.OcayurFormGuard.init();
    }
  });

  // =========================================================================
  // Global Unsaved Form Changes Guard & Discard Logger
  // =========================================================================
  const FORM_META = {
    prescriptionForm: { name: 'Prescription Form', module: 'Prescription' },
    rescheduleForm: { name: 'Reschedule Consultation Form', module: 'Consultation' },
    rescheduleAppointmentForm: { name: 'Reschedule Consultation Form', module: 'Consultation' },
    meetLinkForm: { name: 'Meeting Link Form', module: 'Consultation' },
    dietForm: { name: 'Diet Plan Form', module: 'Diet' },
    bookAppointmentForm: { name: 'Book Consultation Form', module: 'Consultation' },
    recommendPackageForm: { name: 'Recommend Programme Form', module: 'Package' },
    profileForm: { name: 'Doctor Profile Form', module: 'Profile' },
    doctorProfileForm: { name: 'Doctor Profile Form', module: 'Profile' },
    changePasswordForm: { name: 'Change Password Form', module: 'Profile' },
    coursesDetailsForm: { name: 'Workshop Checkout Details Form', module: 'Workshop' },
    checkoutDetailsForm: { name: 'Workshop Checkout Details Form', module: 'Workshop' }
  };

  function resolveFormEl(formOrId) {
    if (!formOrId) return null;
    if (typeof formOrId === 'string') return document.getElementById(formOrId);
    return formOrId instanceof HTMLElement ? formOrId : null;
  }

  function isFormVisible(form) {
    if (!form || !document.body.contains(form)) return false;
    if (form.classList.contains('hidden')) return false;
    const style = window.getComputedStyle(form);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    // Check if inside a closed modal
    const modal = form.closest('.modal-dialog, .meet-modal-backdrop, .booking-modal-overlay');
    if (modal) {
      const mStyle = window.getComputedStyle(modal);
      if (mStyle.display === 'none' || mStyle.visibility === 'hidden') return false;
      if (modal.classList.contains('modal-dialog') && !modal.classList.contains('open') && !modal.classList.contains('active')) {
        return false;
      }
    }
    return true;
  }

  function captureFormSnapshot(form) {
    if (!form) return '';
    const fields = form.querySelectorAll('input, select, textarea');
    const parts = [];
    fields.forEach((el, idx) => {
      if (el.type === 'button' || el.type === 'submit' || el.type === 'reset') return;
      const key = el.name || el.id || String(idx);
      if (el.type === 'checkbox' || el.type === 'radio') {
        parts.push(`${key}=${el.checked ? '1' : '0'}`);
      } else if (el.type === 'file') {
        parts.push(`${key}=files:${el.files ? el.files.length : 0}`);
      } else {
        parts.push(`${key}=${el.value}`);
      }
    });
    parts.push(`custom=${form.dataset.ocayurCustomDirty || '0'}`);
    return parts.join('|');
  }

  function getChangedFieldNames(form) {
    if (!form) return [];
    const changed = [];
    const fields = form.querySelectorAll('input, select, textarea');
    fields.forEach((el) => {
      if (el.type === 'button' || el.type === 'submit' || el.type === 'reset' || el.type === 'hidden') return;
      const label = el.name || el.id || el.placeholder || el.type || 'field';
      if (el.type === 'checkbox' || el.type === 'radio') {
        if (el.checked !== el.defaultChecked) changed.push(label);
      } else if (el.type === 'file') {
        if (el.files && el.files.length > 0) changed.push(label);
      } else if (el.type === 'password') {
        if (el.value !== '') changed.push(label);
      } else if (el.value !== '' && el.value !== el.defaultValue) {
        changed.push(label);
      }
    });
    if (form.dataset.ocayurCustomDirty === '1') {
      changed.push('custom_selection');
    }
    return Array.from(new Set(changed));
  }

  const formStates = new WeakMap();
  const trackedForms = new Set();
  let isBypassingUnload = false;
  let activeConfirmResolve = null;

  function ensureRegistered(form) {
    if (!form || form.id === 'chatInputForm' || form.dataset.ignoreUnsaved === 'true') return null;
    if (!formStates.has(form)) {
      formStates.set(form, {
        snapshot: captureFormSnapshot(form),
        dirty: false
      });
      trackedForms.add(form);
    }
    return formStates.get(form);
  }

  function getConfirmModal() {
    let overlay = document.getElementById('unsavedFormModalOverlay');
    if (overlay) return overlay;

    overlay = document.createElement('div');
    overlay.className = 'unsaved-modal-overlay';
    overlay.id = 'unsavedFormModalOverlay';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.innerHTML = `
      <div class="unsaved-modal-dialog" role="dialog" aria-modal="true" aria-labelledby="unsavedModalTitle">
        <div class="unsaved-modal-header">
          <div class="unsaved-modal-icon-wrap" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
              <line x1="12" y1="9" x2="12" y2="13"></line>
              <line x1="12" y1="17" x2="12.01" y2="17"></line>
            </svg>
          </div>
          <div class="unsaved-modal-heading-text">
            <h3 class="unsaved-modal-title" id="unsavedModalTitle">Unsaved Changes</h3>
            <p class="unsaved-modal-subtitle">Are you sure? It won't be saved.</p>
          </div>
          <button type="button" class="unsaved-modal-close-btn" id="unsavedModalCloseBtn" aria-label="Close popup">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>
        <div class="unsaved-modal-body">
          <p class="unsaved-modal-message">You have filled in changes that haven't been saved yet. If you close or go back now, your entered data will be lost.</p>
        </div>
        <div class="unsaved-modal-footer">
          <button type="button" class="btn-unsaved-stay" id="unsavedStayBtn">No, Keep Editing</button>
          <button type="button" class="btn-unsaved-discard" id="unsavedDiscardBtn">Yes, Discard</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    const closeBtn = overlay.querySelector('#unsavedModalCloseBtn');
    const stayBtn = overlay.querySelector('#unsavedStayBtn');
    const discardBtn = overlay.querySelector('#unsavedDiscardBtn');

    const finish = (confirmed) => {
      overlay.classList.remove('active');
      overlay.setAttribute('aria-hidden', 'true');
      const resolver = activeConfirmResolve;
      activeConfirmResolve = null;
      if (resolver) resolver(confirmed);
    };

    if (closeBtn) closeBtn.addEventListener('click', () => finish(false));
    if (stayBtn) stayBtn.addEventListener('click', () => finish(false));
    if (discardBtn) discardBtn.addEventListener('click', () => finish(true));
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) finish(false);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && overlay.classList.contains('active')) {
        e.stopImmediatePropagation();
        finish(false);
      }
    }, true);

    return overlay;
  }

  function showConfirmPopup() {
    return new Promise((resolve) => {
      const overlay = getConfirmModal();
      activeConfirmResolve = resolve;
      overlay.classList.add('active');
      overlay.setAttribute('aria-hidden', 'false');
    });
  }

  async function logFormDiscard(form, actionType) {
    try {
      const formId = form ? (form.id || 'unknown_form') : 'unknown_form';
      const meta = FORM_META[formId] || { name: formId, module: 'Portal' };
      const doc = window.OcayurAuth ? (window.OcayurAuth.getDoctor() || window.OcayurAuth.getUser() || {}) : {};
      const payload = {
        form_id: formId,
        form_name: meta.name,
        module: meta.module,
        action_type: actionType || 'close',
        page_url: window.location.pathname + window.location.search,
        doctor_id: doc.id || doc.doctor_id || 0,
        doctor_name: doc.full_name || doc.name || '',
        filled_fields: getChangedFieldNames(form)
      };

      const url = window.getApiPath('log_form_discard.php');
      await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true
      });
    } catch (_) {
      // Never block user navigation if logging fails
    }
  }

  window.OcayurFormGuard = {
    init: function () {
      document.querySelectorAll('form').forEach((form) => ensureRegistered(form));

      // Listen for user input/change on any form
      document.addEventListener('input', (e) => {
        const form = e.target && e.target.closest ? e.target.closest('form') : null;
        if (!form) return;
        const st = ensureRegistered(form);
        if (st && e.isTrusted) {
          st.dirty = captureFormSnapshot(form) !== st.snapshot;
        }
      }, true);

      document.addEventListener('change', (e) => {
        const form = e.target && e.target.closest ? e.target.closest('form') : null;
        if (!form) return;
        const st = ensureRegistered(form);
        if (st && e.isTrusted) {
          st.dirty = captureFormSnapshot(form) !== st.snapshot;
        }
      }, true);

      // Intercept link navigation when a visible form has unsaved changes
      document.addEventListener('click', (e) => {
        const anchor = e.target && e.target.closest ? e.target.closest('a[href]') : null;
        if (!anchor) return;
        const href = anchor.getAttribute('href') || '';
        if (!href || href.startsWith('#') || href.startsWith('javascript:') || anchor.target === '_blank' || anchor.dataset.ignoreUnsaved === 'true') {
          return;
        }
        const dirtyForms = this.getVisibleDirtyForms();
        if (dirtyForms.length === 0) return;

        e.preventDefault();
        e.stopPropagation();

        const isBackLink = anchor.classList.contains('btn-prescription-back') || anchor.classList.contains('btn-back-link') || /back/i.test(anchor.textContent || '');
        const actionType = isBackLink ? 'back' : 'navigate';

        this.confirmDiscard(dirtyForms, actionType, () => {
          isBypassingUnload = true;
          window.location.href = anchor.href;
        });
      }, true);

      // Browser tab close / refresh / browser back
      window.addEventListener('beforeunload', (e) => {
        if (isBypassingUnload) return;
        if (this.getVisibleDirtyForms().length > 0) {
          e.preventDefault();
          e.returnValue = '';
        }
      });
    },

    reset: function (formOrId) {
      const form = resolveFormEl(formOrId);
      if (!form) return;
      delete form.dataset.ocayurCustomDirty;
      const st = ensureRegistered(form);
      if (st) {
        st.snapshot = captureFormSnapshot(form);
        st.dirty = false;
      }
    },

    markClean: function (formOrId) {
      this.reset(formOrId);
    },

    markDirty: function (formOrId) {
      const form = resolveFormEl(formOrId);
      if (!form) return;
      form.dataset.ocayurCustomDirty = '1';
      const st = ensureRegistered(form);
      if (st) st.dirty = true;
    },

    isDirty: function (formOrId) {
      const form = resolveFormEl(formOrId);
      if (!form) return false;
      const st = ensureRegistered(form);
      if (!st) return false;
      return st.dirty || captureFormSnapshot(form) !== st.snapshot;
    },

    getVisibleDirtyForms: function () {
      const result = [];
      trackedForms.forEach((form) => {
        if (isFormVisible(form) && this.isDirty(form)) {
          result.push(form);
        }
      });
      return result;
    },

    confirmDiscard: async function (formOrList, actionType, onConfirm) {
      const list = Array.isArray(formOrList)
        ? formOrList.map(resolveFormEl).filter(Boolean)
        : [resolveFormEl(formOrList)].filter(Boolean);

      const dirtyList = list.filter((f) => this.isDirty(f));
      if (dirtyList.length === 0) {
        if (typeof onConfirm === 'function') onConfirm();
        return true;
      }

      const confirmed = await showConfirmPopup();
      if (!confirmed) return false;

      for (const f of dirtyList) {
        await logFormDiscard(f, actionType || 'close');
        this.markClean(f);
      }

      if (typeof onConfirm === 'function') onConfirm();
      return true;
    },

    guardClose: function (formOrId, closeFn, actionType) {
      return this.confirmDiscard(formOrId, actionType || 'close', closeFn);
    }
  };
})();

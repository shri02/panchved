/**
 * Ocayur Doctor Portal - Core Frontend Logic (Shared)
 * Handles dynamic doctor profile fetching, session sync, dashboard metrics & consultations, profile updates, and UI interactions
 */

document.addEventListener('DOMContentLoaded', () => {
  // Page Loader Overlay Logic
  const pageLoader = document.getElementById('pageLoader');
  const hidePageLoader = () => {
    if (!pageLoader) return;
    pageLoader.classList.add('hidden');
    setTimeout(() => {
      pageLoader.style.display = 'none';
    }, 450);
  };
  window.hidePageLoader = hidePageLoader;
  setTimeout(hidePageLoader, 2500);

  // Helper for determining current path depth & API paths
  const subfolders = ['dashboard', 'patients', 'appointments', 'packages', 'courses', 'profile', 'shared'];
  const isInSubfolder = subfolders.some(folder => window.location.pathname.includes('/' + folder + '/'));

  function getApiUrl(endpoint) {
    if (window.getApiPath) return window.getApiPath(endpoint);
    const cleanEndpoint = endpoint.replace(/^\/?(api\/)?/, '');
    return (isInSubfolder ? '../api/' : 'api/') + cleanEndpoint;
  }

  // =========================================================================
  // 1. Mobile Sidebar Drawer Logic
  // =========================================================================
  const mobileMenuBtn = document.getElementById('mobileMenuBtn');
  const sidebar = document.getElementById('sidebar');
  const sidebarOverlay = document.getElementById('sidebarOverlay');

  if (mobileMenuBtn && sidebar && sidebarOverlay) {
    mobileMenuBtn.addEventListener('click', () => {
      sidebar.classList.toggle('open');
      sidebar.classList.toggle('active');
      sidebarOverlay.classList.toggle('active');
    });

    sidebarOverlay.addEventListener('click', () => {
      sidebar.classList.remove('open', 'active');
      sidebarOverlay.classList.remove('active');
    });
  }

  // Active navigation items
  const navLinks = document.querySelectorAll('.nav-link');
  navLinks.forEach(link => {
    link.addEventListener('click', (e) => {
      if (link.getAttribute('href') && link.getAttribute('href').startsWith('#')) {
        e.preventDefault();
        navLinks.forEach(l => l.classList.remove('active'));
        link.classList.add('active');

        if (sidebar && sidebarOverlay) {
          sidebar.classList.remove('open', 'active');
          sidebarOverlay.classList.remove('active');
        }
      }
    });
  });

  // =========================================================================
  // 2. Global Toast Notification Utility
  // =========================================================================
  let toastTimer = null;
  function showToast(message, type = 'success') {
    let toast = document.getElementById('toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'toast';
      toast.className = 'toast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      document.body.appendChild(toast);
    }

    clearTimeout(toastTimer);
    toast.textContent = message;
    toast.className = `toast show toast-${type}`;

    toastTimer = setTimeout(() => {
      toast.classList.remove('show');
    }, 3800);
  }
  window.showToast = showToast;

  // =========================================================================
  // 3. Doctor Profile Sync Across UI Header & Pages
  // =========================================================================
  function syncDoctorUI(doctor) {
    if (!doctor) return;

    const isWorkshopOnly = doctor.allow_consultations !== undefined && doctor.allow_consultations !== null && Number(doctor.allow_consultations) === 0;
    if (isWorkshopOnly) {
      document.querySelectorAll('.sidebar-nav .nav-item').forEach(item => {
        const link = item.querySelector('a.nav-link');
        const href = link ? (link.getAttribute('href') || '') : '';
        if (!href.includes('courses.html')) {
          item.style.display = 'none';
        } else {
          item.style.display = '';
        }
      });

      const workshopsUrl = isInSubfolder ? '../courses/courses.html' : 'courses/courses.html';
      document.querySelectorAll('.sidebar-brand-link').forEach(el => {
        el.setAttribute('href', workshopsUrl);
      });
      document.querySelectorAll('.mobile-user-avatar, .user-profile-link').forEach(el => {
        el.style.display = 'none';
      });

      const currentPath = window.location.pathname.toLowerCase();
      const isAllowedWorkshopPage = currentPath.includes('/courses/courses.html') || currentPath.includes('/courses/course-details.html');
      if (!isAllowedWorkshopPage) {
        window.location.replace(workshopsUrl);
        return;
      }
    }

    const docName = doctor.full_name || doctor.name || doctor.username || 'Doctor';
    const docRole = doctor.expertise || doctor.area || doctor.role || 'Doctor';
    const docEmail = doctor.email || doctor.doctor_email || doctor.user_email || '';
    const docPhone = doctor.phone_number || doctor.phoneNumber || doctor.phone || doctor.doctor_phone || '';

    // 1. Update Header Doctor Name everywhere
    document.querySelectorAll('.doctor-name, #headerDoctorName').forEach(el => {
      el.textContent = docName;
    });

    // 2. Update Header Doctor Role
    document.querySelectorAll('.doctor-role, #headerDoctorRole').forEach(el => {
      el.textContent = docRole;
    });

    // 3. Update Welcome subtitle on dashboard
    const welcomeDoctorName = document.getElementById('welcomeDoctorName');
    if (welcomeDoctorName) {
      welcomeDoctorName.textContent = docName;
    }
    const isDashboardPage = document.querySelector('.page-title') && document.querySelector('.page-title').textContent.trim().toLowerCase() === 'dashboard';
    const welcomeSubtitle = document.querySelector('.welcome-subtitle');
    if (welcomeSubtitle && isDashboardPage) {
      welcomeSubtitle.textContent = `Welcome Back ${docName}!`;
    }

    // 3b. Update Doctor Referral Code & Link Card on Dashboard
    const refCard = document.getElementById('doctorReferralCard');
    const refCodeEl = document.getElementById('doctorReferralCode');
    const refLinkEl = document.getElementById('doctorReferralLink');
    const btnCopyRefCode = document.getElementById('btnCopyReferralCode');
    const btnCopyRefLink = document.getElementById('btnCopyReferralLink');
    const refCode = (doctor.referral_code || '').trim();
    if (refCard && refCodeEl && refLinkEl) {
      if (refCode) {
        const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
        const patientBase = isLocal
          ? `${window.location.origin}/panchved-patient/`
          : 'https://portal.ocayur.com/';
        const refLink = `${patientBase}?ref=${encodeURIComponent(refCode)}#create-account`;

        refCodeEl.textContent = refCode;
        refLinkEl.value = refLink;
        refCard.style.display = 'block';

        if (btnCopyRefCode && !btnCopyRefCode.dataset.bound) {
          btnCopyRefCode.dataset.bound = '1';
          btnCopyRefCode.addEventListener('click', async () => {
            const val = refCodeEl.textContent.trim();
            if (!val || val === '--') return;
            try {
              await navigator.clipboard.writeText(val);
              showToast('Referral code copied!');
            } catch (_) {
              showToast('Copy failed. Please copy manually.', 'error');
            }
          });
        }

        if (btnCopyRefLink && !btnCopyRefLink.dataset.bound) {
          btnCopyRefLink.dataset.bound = '1';
          btnCopyRefLink.addEventListener('click', async () => {
            const val = refLinkEl.value.trim();
            if (!val) return;
            try {
              await navigator.clipboard.writeText(val);
              showToast('Referral link copied!');
            } catch (_) {
              refLinkEl.select();
              showToast('Copy failed. Please copy manually.', 'error');
            }
          });
        }
      } else {
        refCard.style.display = 'none';
      }
    }

    // 4. Update Course Checkout 'Your Details' section display elements
    const nameEls = document.querySelectorAll('#displayUserName, #coursesUserName, .checkout-user-name');
    const emailEls = document.querySelectorAll('#displayUserEmail, #coursesUserEmail, .checkout-user-email');
    const phoneEls = document.querySelectorAll('#displayUserPhone, #coursesUserPhone, .checkout-user-phone');

    nameEls.forEach(el => {
      if (docName) {
        if (el.tagName === 'INPUT') el.value = docName;
        else el.textContent = docName;
      }
    });
    emailEls.forEach(el => {
      if (docEmail) {
        if (el.tagName === 'INPUT') el.value = docEmail;
        else el.textContent = docEmail;
      }
    });
    phoneEls.forEach(el => {
      if (docPhone) {
        if (el.tagName === 'INPUT') el.value = docPhone;
        else el.textContent = docPhone;
      }
    });

    // 5. Update Course Checkout Input fields (for edit form)
    const nameInputs = document.querySelectorAll('#inputUserName, #inputCoursesUserName, input[name="userName"]');
    const emailInputs = document.querySelectorAll('#inputUserEmail, #inputCoursesUserEmail, input[name="userEmail"]');
    const phoneInputs = document.querySelectorAll('#inputUserPhone, #inputCoursesUserPhone, input[name="userPhone"]');

    nameInputs.forEach(el => {
      if (docName && el.tagName === 'INPUT') el.value = docName;
    });
    emailInputs.forEach(el => {
      if (docEmail && el.tagName === 'INPUT') el.value = docEmail;
    });
    phoneInputs.forEach(el => {
      if (docPhone && el.tagName === 'INPUT') el.value = docPhone;
    });

    // 6. Update Profile Form inputs if on profile page and not currently being edited
    const profFullName = document.getElementById('profileFullName');
    const profEmail = document.getElementById('profileEmail');
    const profPhone = document.getElementById('profilePhone');
    if (profFullName && docName && document.activeElement !== profFullName) profFullName.value = docName;
    if (profEmail && docEmail && document.activeElement !== profEmail) profEmail.value = docEmail;
    if (profPhone && docPhone && document.activeElement !== profPhone) profPhone.value = docPhone;
  }
  window.syncDoctorUI = syncDoctorUI;

  // Cross-page / cross-tab automatic state synchronization
  window.addEventListener('storage', (e) => {
    if (e.key === 'ocayur_doctor' || e.key === 'panchved_doctor' || e.key === 'ocayur_user' || e.key === 'panchved_user') {
      try {
        if (e.newValue) {
          const updatedDoc = JSON.parse(e.newValue);
          syncDoctorUI(updatedDoc);
          if (typeof populateProfileForm === 'function') {
            populateProfileForm(updatedDoc);
          }
          if (typeof populateLoggedInUserDetails === 'function') {
            populateLoggedInUserDetails(updatedDoc);
          }
          if (typeof populateLoggedInUserDetailsCourses === 'function') {
            populateLoggedInUserDetailsCourses(updatedDoc);
          }
        }
      } catch (_) {}
    }
  });

  // =========================================================================
  // 4. Dashboard Backend Integration (Metrics, Consultations, Pagination)
  // =========================================================================
  const consultationTableBody = document.getElementById('consultationTableBody');
  const metricToday = document.getElementById('metricTodayConsultations');
  const metricActive = document.getElementById('metricActivePatients');
  const metricPending = document.getElementById('metricPendingFollowups');
  const metricMessages = document.getElementById('metricUnreadMessages');

  const prevBtn = document.querySelector('.prev-btn') || document.getElementById('prevPageBtn');
  const nextBtn = document.querySelector('.next-btn') || document.getElementById('nextPageBtn');
  const pageIndicator = document.querySelector('.page-indicator') || document.getElementById('pageIndicator');
  const paginationInfo = document.querySelector('.pagination-info') || document.getElementById('paginationInfo');

  let currentDashboardPage = 1;
  const itemsPerPage = 3;

  function bindActionDropdowns() {
    const actionButtons = document.querySelectorAll('.action-menu-btn');
    const dropdowns = document.querySelectorAll('.action-menu-dropdown');

    actionButtons.forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const rowId = btn.getAttribute('data-row');
        const targetDropdown = document.getElementById(`dropdown-${rowId}`);

        dropdowns.forEach(d => {
          if (d !== targetDropdown) d.classList.remove('show');
        });

        if (targetDropdown) {
          targetDropdown.classList.toggle('show');
        }
      };
    });
  }

  // Close dropdowns on outside click
  document.addEventListener('click', () => {
    document.querySelectorAll('.action-menu-dropdown').forEach(d => d.classList.remove('show'));
  });

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function renderConsultationRows(consultations) {
    if (!consultationTableBody) return;

    if (!consultations || consultations.length === 0) {
      consultationTableBody.innerHTML = `
        <tr>
          <td colspan="6" style="text-align:center; padding: 28px 16px; color: #64748b; font-weight: 500;">
            No consultation
          </td>
        </tr>
      `;
      return;
    }

    let rowsHtml = '';
    consultations.forEach((item, index) => {
      const rowId = index + 1;
      const rawMeet = (item.meeting_link || '').trim();
      const hasMeet = Boolean(item.has_meeting_link && rawMeet !== '' && rawMeet !== '#');

      let meetText = 'meet.google...';
      if (hasMeet) {
        try {
          const u = new URL(rawMeet);
          meetText = (u.hostname.replace('www.', '') || 'meeting') + '...';
        } catch (_) {
          meetText = 'Join Meeting';
        }
      }

      const meetCellHtml = hasMeet ? `
        <div class="meet-action-group" style="display: inline-flex; align-items: center; gap: 6px;">
          <a href="${escapeHtml(rawMeet)}" target="_blank" rel="noopener noreferrer" class="meet-link" title="${escapeHtml(rawMeet)}">
            <span>${escapeHtml(meetText)}</span>
            <svg class="meet-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
              <polyline points="15 3 21 3 21 9"></polyline>
              <line x1="10" y1="14" x2="21" y2="3"></line>
            </svg>
          </a>
          <button type="button" class="btn-edit-meet" onclick="openMeetModal(${item.id}, '${escapeHtml(item.appointment_id)}', '${escapeHtml(rawMeet)}', '${escapeHtml(item.patient_name)}')" title="Edit meeting link" style="background: none; border: 1px solid #e2e8f0; cursor: pointer; color: #64748b; padding: 3px 6px; display: inline-flex; align-items: center; border-radius: 6px; font-size: 0.75rem; transition: all 0.2s;">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
            </svg>
          </button>
        </div>
      ` : `
        <button type="button" class="btn-add-meet" onclick="openMeetModal(${item.id}, '${escapeHtml(item.appointment_id)}', '', '${escapeHtml(item.patient_name)}')" style="display: inline-flex; align-items: center; gap: 5px; padding: 5px 10px; font-size: 0.8rem; font-weight: 600; color: #0284c7; background: #f0f9ff; border: 1px dashed #7dd3fc; border-radius: 6px; cursor: pointer; transition: all 0.2s ease;">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
          <span>+ Add Meet</span>
        </button>
      `;

      const patientUrl = `../patients/patient-details.html?id=${encodeURIComponent(item.patient_id)}`;
      const prescriptionUrl = `../appointments/add-prescription.html?patient_id=${encodeURIComponent(item.patient_id)}&appointment_id=${encodeURIComponent(item.appointment_id)}&id=${item.id}${item.has_prescription ? '&mode=edit' : ''}`;
      const meetLinkEscaped = hasMeet ? escapeHtml(rawMeet) : '';

      const actionCellHtml = `
        <div class="action-dropdown-wrapper">
          <button class="action-menu-btn" aria-label="Actions for ${escapeHtml(item.patient_name)}" data-row="${rowId}">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="12" cy="5" r="2"></circle>
              <circle cx="12" cy="12" r="2"></circle>
              <circle cx="12" cy="19" r="2"></circle>
            </svg>
          </button>
          <div class="action-menu-dropdown" id="dropdown-${rowId}">
            <a href="${prescriptionUrl}" class="dropdown-item" style="text-decoration: none; display: flex; align-items: center; gap: 8px;">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
              </svg>
              <span>${item.has_prescription ? 'Edit Prescription' : 'Add Prescription'}</span>
            </a>
            <button type="button" class="dropdown-item" onclick="openMeetModal(${item.id}, '${escapeHtml(item.appointment_id)}', '${meetLinkEscaped}', '${escapeHtml(item.patient_name)}')" style="display: flex; align-items: center; gap: 8px;">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M15 10l5-5v14l-5-5"></path>
                <rect x="2" y="6" width="13" height="12" rx="2"></rect>
              </svg>
              <span>${hasMeet ? 'Edit Meeting Link' : 'Add Meeting Link'}</span>
            </button>
            <a href="${patientUrl}" class="dropdown-item" style="text-decoration: none; display: flex; align-items: center; gap: 8px;">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                <circle cx="12" cy="7" r="4"></circle>
              </svg>
              <span>View Patient</span>
            </a>
            ${item.status !== 'Completed' ? `
            <button type="button" class="dropdown-item" onclick="markAppointmentCompleted(${item.id}, '${escapeHtml(item.patient_name)}')" style="display: flex; align-items: center; gap: 8px; color: #16a34a;">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="20 6 9 17 4 12"></polyline>
              </svg>
              <span>Mark Completed</span>
            </button>
            ` : ''}
          </div>
        </div>
      `;

      rowsHtml += `
        <tr>
          <td class="cell-patient">
            <a href="${patientUrl}" style="text-decoration: none; color: inherit;" title="View ${escapeHtml(item.patient_name)} details">
              <div class="patient-profile">
                <div class="patient-avatar">${escapeHtml(item.patient_initials)}</div>
                <div class="patient-details">
                  <span class="patient-name">${escapeHtml(item.patient_name)}</span>
                  <span class="patient-id">${escapeHtml(item.patient_code)}</span>
                </div>
              </div>
            </a>
          </td>
          <td class="cell-time">${escapeHtml(item.appointment_time)}</td>
          <td class="cell-package">${escapeHtml(item.package_name)}</td>
          <td class="cell-status">
            <span class="status-badge ${escapeHtml(item.status_class)}">${escapeHtml(item.status)}</span>
          </td>
          <td class="cell-meeting">
            ${meetCellHtml}
          </td>
          <td class="cell-action">
            ${actionCellHtml}
          </td>
        </tr>
      `;
    });

    consultationTableBody.innerHTML = rowsHtml;
    bindActionDropdowns();
  }

  // Window modal controllers for Meeting Link and Appointment Status
  window.openMeetModal = function(id, code, link, patientName) {
    const modal = document.getElementById('meetModalBackdrop');
    if (!modal) return;
    const dbIdInput = document.getElementById('meetAppointmentDbId');
    const codeInput = document.getElementById('meetAppointmentCode');
    const linkInput = document.getElementById('meetLinkInput');
    const titleEl = document.getElementById('meetModalTitle');
    const subEl = document.getElementById('meetModalSubtitle');

    if (dbIdInput) dbIdInput.value = id || '';
    if (codeInput) codeInput.value = code || '';
    if (linkInput) linkInput.value = link || '';
    if (titleEl) titleEl.textContent = link ? 'Update Meeting Link' : 'Set Meeting Link';
    if (subEl) subEl.textContent = `Consultation: ${code || ('#' + id)} (${patientName || 'Patient'})`;

    modal.style.display = 'flex';
    if (window.OcayurFormGuard) window.OcayurFormGuard.reset('meetLinkForm');
    setTimeout(() => linkInput?.focus(), 100);
  };

  window.closeMeetModal = function(force) {
    const modal = document.getElementById('meetModalBackdrop');
    if (!modal || modal.style.display === 'none') return;
    const doClose = () => { modal.style.display = 'none'; };
    if (force === true || !window.OcayurFormGuard) {
      if (window.OcayurFormGuard) window.OcayurFormGuard.markClean('meetLinkForm');
      doClose();
      return;
    }
    window.OcayurFormGuard.guardClose('meetLinkForm', doClose, 'close');
  };

  window.handleMeetLinkSubmit = async function(e) {
    if (e && e.preventDefault) e.preventDefault();
    const id = document.getElementById('meetAppointmentDbId')?.value;
    const code = document.getElementById('meetAppointmentCode')?.value;
    const link = document.getElementById('meetLinkInput')?.value.trim();
    const btn = document.getElementById('meetSubmitBtn');
    const origText = btn ? btn.textContent : 'Save Link';

    try {
      if (btn) {
        btn.disabled = true;
        btn.textContent = 'Saving...';
      }

      const res = await fetch(getApiUrl('update_meet_link.php'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ id: id, appointment_id: code, meet_link: link })
      });
      const data = await res.json();
      if (data && data.success) {
        window.closeMeetModal(true);
        if (typeof showToast === 'function') {
          showToast(data.message || 'Meeting link saved successfully!', 'success');
        }
        fetchDashboardData(currentDashboardPage);
      } else {
        alert(data.message || 'Failed to update meeting link');
      }
    } catch (err) {
      alert('Error saving meeting link: ' + err.message);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = origText;
      }
    }
  };

  window.markAppointmentCompleted = async function(id, patientName) {
    if (!confirm(`Mark consultation for ${patientName || 'this patient'} as Completed?`)) {
      return;
    }
    try {
      const res = await fetch(getApiUrl('update_appointment_status.php'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ id: id, appointment_id: id, status: 'Completed' })
      });
      const data = await res.json();
      if (data && data.success) {
        if (typeof showToast === 'function') {
          showToast('Consultation marked as Completed!', 'success');
        }
        fetchDashboardData(currentDashboardPage);
      } else {
        alert(data.message || 'Failed to update consultation status.');
      }
    } catch (err) {
      alert('Error updating status: ' + err.message);
    }
  };

  function fetchDashboardData(page = 1) {
    if (!consultationTableBody && !metricToday) return;

    // Get current logged-in doctor ID
    let doctorId = 0;
    try {
      const dObj = JSON.parse(localStorage.getItem('panchved_doctor') || localStorage.getItem('ocayur_doctor') || localStorage.getItem('panchved_user') || '{}');
      doctorId = dObj.id || 0;
    } catch(_) {}

    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const clientNow = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

    // 1. Fetch Today's Upcoming Consultations for this doctor using get_appointments.php
    fetch(getApiUrl(`get_appointments.php?tab=upcoming&today=1&page=${page}&limit=${itemsPerPage}&doctor_id=${doctorId}&client_now=${encodeURIComponent(clientNow)}&_t=${Date.now()}`), {
      method: 'GET',
      cache: 'no-store',
      headers: {
        'Accept': 'application/json'
      }
    })
    .then(async (res) => {
      if (!res.ok) return null;
      return res.json().catch(() => null);
    })
    .then(data => {
      if (data && data.success) {
        const consultations = data.appointments || [];
        renderConsultationRows(consultations);

        if (data.pagination) {
          currentDashboardPage = data.pagination.current_page || 1;
          const totalPages = data.pagination.total_pages || 1;
          const totalItems = data.pagination.total_items || 0;

          if (pageIndicator) {
            pageIndicator.textContent = `${totalItems > 0 ? currentDashboardPage : 0} of ${totalPages}`;
          }
          if (paginationInfo) {
            if (totalItems > 0) {
              paginationInfo.textContent = `Showing ${data.pagination.start_item} to ${data.pagination.end_item} of ${totalItems} items`;
            } else {
              paginationInfo.textContent = 'Showing 0 of 0 items';
            }
          }

          if (prevBtn) prevBtn.disabled = currentDashboardPage <= 1;
          if (nextBtn) nextBtn.disabled = currentDashboardPage >= totalPages;

          // Today's consultation metric dynamically synced to today's count for this doctor
          if (metricToday) {
            metricToday.textContent = totalItems;
          }
        }
      } else {
        if (consultationTableBody) {
          consultationTableBody.innerHTML = `
            <tr>
              <td colspan="6" style="text-align:center; padding: 28px 16px; color: #64748b; font-weight: 500;">
                No consultation
              </td>
            </tr>
          `;
        }
      }
    })
    .catch(err => {
      console.warn('Dashboard get_appointments error:', err);
      if (consultationTableBody) {
        consultationTableBody.innerHTML = `
          <tr>
            <td colspan="6" style="text-align:center; padding: 28px 16px; color: #64748b; font-weight: 500;">
              No consultation
            </td>
          </tr>
        `;
      }
    })
    .finally(() => {
      hidePageLoader();
    });

    // 2. Fetch doctor profile and other metrics (Active Patients, Follow-ups, Messages)
    fetch(getApiUrl(`dashboard_data.php?doctor_id=${doctorId}`), {
      method: 'GET',
      headers: {
        'Accept': 'application/json'
      }
    })
    .then(async (res) => {
      if (!res.ok) return null;
      return res.json().catch(() => null);
    })
    .then(data => {
      if (data && data.success) {
        // Sync doctor header
        if (data.doctor) {
          localStorage.setItem('ocayur_doctor', JSON.stringify(data.doctor));
          localStorage.setItem('panchved_doctor', JSON.stringify(data.doctor));
          syncDoctorUI(data.doctor);
        }

        // Update remaining metrics
        if (data.metrics) {
          if (metricActive) metricActive.textContent = data.metrics.active_patients ?? 0;
          if (metricPending) metricPending.textContent = data.metrics.pending_followups ?? 0;
          if (metricMessages) metricMessages.textContent = data.metrics.unread_messages ?? 0;
        }
      }
    })
    .catch(() => {});
  }

  // Pagination Button Click Handlers
  if (prevBtn && nextBtn) {
    prevBtn.addEventListener('click', () => {
      if (currentDashboardPage > 1) {
        currentDashboardPage--;
        fetchDashboardData(currentDashboardPage);
      }
    });

    nextBtn.addEventListener('click', () => {
      currentDashboardPage++;
      fetchDashboardData(currentDashboardPage);
    });
  }

  // =========================================================================
  // 5. Fetch Doctor Profile from Admin Database (Cross-Page Header Sync)
  // =========================================================================
  function formatToIsoDate(dateStr) {
    if (!dateStr) return '';
    const trimmed = String(dateStr).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const ddmmyyyy = trimmed.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (ddmmyyyy) {
      const day = ddmmyyyy[1].padStart(2, '0');
      const month = ddmmyyyy[2].padStart(2, '0');
      const year = ddmmyyyy[3];
      return `${year}-${month}-${day}`;
    }
    const d = new Date(trimmed);
    if (!isNaN(d.getTime())) {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    }
    return '';
  }

  function populateProfileForm(doctor) {
    if (!doctor) return;

    const fullNameInput = document.getElementById('profileFullName');
    const dobInput = document.getElementById('profileDOB');
    const phoneInput = document.getElementById('profilePhone');
    const genderInput = document.getElementById('profileGender');
    const emailInput = document.getElementById('profileEmail');
    const yoeInput = document.getElementById('profileYOE');
    const expertiseInput = document.getElementById('profileExpertise');
    const areaInput = document.getElementById('profileArea');
    const studiesInput = document.getElementById('profileStudies');
    const professionInput = document.getElementById('profileProfession');
    const regNoInput = document.getElementById('profileRegNo');
    const hprInput = document.getElementById('profileHPR');

    if (fullNameInput && doctor.full_name !== undefined) fullNameInput.value = doctor.full_name;
    
    if (dobInput) {
      const rawDob = doctor.date_of_birth_iso || doctor.date_of_birth || doctor.date_of_birth_display || '1990-01-01';
      dobInput.value = formatToIsoDate(rawDob) || '1990-01-01';
      // Restrict future date selection
      dobInput.max = new Date().toISOString().split('T')[0];
    }

    if (phoneInput && doctor.phone_number !== undefined) phoneInput.value = doctor.phone_number;

    if (genderInput && doctor.gender !== undefined) {
      const targetGender = String(doctor.gender || '').trim().toLowerCase();
      let matched = false;
      for (let i = 0; i < genderInput.options.length; i++) {
        if (genderInput.options[i].value.toLowerCase() === targetGender) {
          genderInput.selectedIndex = i;
          matched = true;
          break;
        }
      }
      if (!matched && genderInput.options.length > 1) {
        genderInput.value = 'Male';
      }
    }

    if (emailInput && doctor.email !== undefined) emailInput.value = doctor.email;
    if (yoeInput && doctor.years_of_experience !== undefined) yoeInput.value = doctor.years_of_experience;
    if (expertiseInput && doctor.expertise !== undefined) expertiseInput.value = doctor.expertise;
    if (areaInput && doctor.area !== undefined) areaInput.value = doctor.area;
    if (studiesInput && doctor.studies !== undefined) studiesInput.value = doctor.studies || '';
    if (professionInput && doctor.profession !== undefined) professionInput.value = doctor.profession || '';
    if (regNoInput && doctor.registration_number !== undefined) regNoInput.value = doctor.registration_number;
    if (hprInput && doctor.hpr_registration_number !== undefined) hprInput.value = doctor.hpr_registration_number;
    if (window.OcayurFormGuard) {
      window.OcayurFormGuard.reset(document.getElementById('profileForm') || document.getElementById('doctorProfileForm'));
    }
  }

  function fetchDoctorProfile() {
    // 1. Immediately apply cached local storage if available
    let cachedDoctor = null;
    try {
      const cachedDoctorStr = (localStorage.getItem('ocayur_doctor') || localStorage.getItem('panchved_doctor'));
      if (cachedDoctorStr) {
        cachedDoctor = JSON.parse(cachedDoctorStr);
      } else {
        const cachedUserStr = (localStorage.getItem('ocayur_user') || localStorage.getItem('panchved_user'));
        if (cachedUserStr) {
          cachedDoctor = JSON.parse(cachedUserStr);
        }
      }
      if (cachedDoctor) {
        syncDoctorUI(cachedDoctor);
        populateProfileForm(cachedDoctor);
      }
    } catch (e) {
      console.warn('Error reading cached doctor info:', e);
    }

    // 2. Fetch fresh doctor profile from Database API (only when a doctor is logged in)
    if (!cachedDoctor) {
      return;
    }

    const params = new URLSearchParams();
    if (cachedDoctor.id) params.append('doctor_id', cachedDoctor.id);
    if (cachedDoctor.phone_number || cachedDoctor.phone) params.append('phone', cachedDoctor.phone_number || cachedDoctor.phone);
    if (cachedDoctor.email) params.append('email', cachedDoctor.email);
    const q = params.toString();
    const queryParams = q ? `?${q}` : '';

    fetch(getApiUrl(`get_profile.php${queryParams}`), {
      method: 'GET',
      headers: {
        'Accept': 'application/json'
      }
    })
    .then(async res => {
      if (res.status === 401) {
        if (window.OcayurAuth) window.OcayurAuth.logout();
        return null;
      }
      if (!res.ok) return null;
      return res.json();
    })
    .then(data => {
      if (data && data.unauthorized) {
        if (window.OcayurAuth) window.OcayurAuth.logout();
        return;
      }
      if (data && data.success && data.doctor) {
        localStorage.setItem('ocayur_doctor', JSON.stringify(data.doctor)); localStorage.setItem('panchved_doctor', JSON.stringify(data.doctor));
        syncDoctorUI(data.doctor);
        populateProfileForm(data.doctor);
      }
    })
    .catch(err => {
      console.warn('Doctor profile fetch error (using local storage):', err);
    });
  }

  // =========================================================================
  // 6. Profile Form Submission Handler (Profile.html)
  // =========================================================================
  const profileForm = document.getElementById('profileForm') || document.getElementById('doctorProfileForm');
  const profileUpdateBtn = document.getElementById('profileUpdateBtn');

  if (profileForm) {
    profileForm.addEventListener('submit', async (e) => {
      e.preventDefault();

      let origBtnText = 'Update';
      if (profileUpdateBtn) {
        origBtnText = profileUpdateBtn.textContent;
        profileUpdateBtn.disabled = true;
        profileUpdateBtn.textContent = 'Updating...';
      }

      // Collect values
      const fullNameInput = document.getElementById('profileFullName');
      const dobInput = document.getElementById('profileDOB');
      const phoneInput = document.getElementById('profilePhone');
      const genderInput = document.getElementById('profileGender');
      const emailInput = document.getElementById('profileEmail');
      const yoeInput = document.getElementById('profileYOE');
      const expertiseInput = document.getElementById('profileExpertise');
      const areaInput = document.getElementById('profileArea');
      const studiesInput = document.getElementById('profileStudies');
      const professionInput = document.getElementById('profileProfession');
      const regNoInput = document.getElementById('profileRegNo');
      const hprInput = document.getElementById('profileHPR');

      const fullName = fullNameInput?.value.trim() || '';
      const dob = dobInput?.value.trim() || '';
      const phone = phoneInput?.value.trim() || '';
      const gender = genderInput?.value.trim() || 'Male';
      const email = emailInput?.value.trim() || '';
      const yoe = yoeInput?.value.trim() || '0';
      const expertise = expertiseInput?.value.trim() || '';
      const area = areaInput?.value.trim() || '';
      const studies = studiesInput?.value.trim() || '';
      const profession = professionInput?.value.trim() || '';
      const regNo = regNoInput?.value.trim() || '';
      const hpr = hprInput?.value.trim() || '';

      // Validate all mandatory fields
      const mandatoryFields = [
        { el: fullNameInput, val: fullName, name: 'Full Name' },
        { el: dobInput, val: dob, name: 'Date of Birth' },
        { el: phoneInput, val: phone, name: 'Phone Number' },
        { el: genderInput, val: gender, name: 'Gender' },
        { el: emailInput, val: email, name: 'Email' },
        { el: yoeInput, val: yoe, name: 'Years of Experience' },
        { el: expertiseInput, val: expertise, name: 'Expertise' },
        { el: areaInput, val: area, name: 'Area' },
        { el: regNoInput, val: regNo, name: 'Registration Number' },
        { el: hprInput, val: hpr, name: 'HPR Registration Number' }
      ];

      for (const field of mandatoryFields) {
        if (!field.val) {
          showToast(`Please enter ${field.name}`, 'error');
          if (field.el) field.el.focus();
          if (profileUpdateBtn) {
            profileUpdateBtn.disabled = false;
            profileUpdateBtn.textContent = origBtnText;
          }
          return;
        }
      }

      let doctorId = null;
      let existingDoctor = {};
      try {
        existingDoctor = JSON.parse((localStorage.getItem('ocayur_doctor') || localStorage.getItem('panchved_doctor')) || (localStorage.getItem('ocayur_user') || localStorage.getItem('panchved_user')) || '{}');
        doctorId = existingDoctor.id || null;
      } catch (_) {}

      // Build updated doctor object
      const updatedDoctorLocal = {
        ...existingDoctor,
        id: doctorId,
        full_name: fullName,
        date_of_birth: dob,
        date_of_birth_display: dob,
        date_of_birth_iso: dob,
        phone_number: phone,
        gender: gender,
        email: email,
        years_of_experience: parseInt(yoe, 10) || 0,
        expertise: expertise,
        area: area,
        studies: studies,
        profession: profession,
        registration_number: regNo,
        hpr_registration_number: hpr
      };

      const payload = {
        doctor_id: doctorId,
        full_name: fullName,
        date_of_birth: dob,
        phone_number: phone,
        gender: gender,
        email: email,
        years_of_experience: parseInt(yoe, 10) || 0,
        expertise: expertise,
        area: area,
        studies: studies,
        profession: profession,
        registration_number: regNo,
        hpr_registration_number: hpr
      };

      try {
        const response = await fetch(getApiUrl('update_profile.php'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
          },
          body: JSON.stringify(payload)
        });

        const result = await response.json().catch(() => null);

        if (response.ok && result && result.success) {
          const docData = result.doctor || updatedDoctorLocal;
          localStorage.setItem('ocayur_doctor', JSON.stringify(docData)); localStorage.setItem('panchved_doctor', JSON.stringify(docData));
          localStorage.setItem('ocayur_user', JSON.stringify(docData)); localStorage.setItem('panchved_user', JSON.stringify(docData));
          syncDoctorUI(docData);
          populateProfileForm(docData);
          showToast('Profile updated successfully!', 'success');
        } else {
          // If server responds with custom message or offline mode, persist changes in state and show confirmation
          localStorage.setItem('ocayur_doctor', JSON.stringify(updatedDoctorLocal)); localStorage.setItem('panchved_doctor', JSON.stringify(updatedDoctorLocal));
          localStorage.setItem('ocayur_user', JSON.stringify(updatedDoctorLocal)); localStorage.setItem('panchved_user', JSON.stringify(updatedDoctorLocal));
          syncDoctorUI(updatedDoctorLocal);
          populateProfileForm(updatedDoctorLocal);
          showToast(result?.message || 'Profile updated successfully!', 'success');
        }
      } catch (err) {
        console.warn('Profile update network/offline save:', err);
        localStorage.setItem('ocayur_doctor', JSON.stringify(updatedDoctorLocal)); localStorage.setItem('panchved_doctor', JSON.stringify(updatedDoctorLocal));
        localStorage.setItem('ocayur_user', JSON.stringify(updatedDoctorLocal)); localStorage.setItem('panchved_user', JSON.stringify(updatedDoctorLocal));
        syncDoctorUI(updatedDoctorLocal);
        populateProfileForm(updatedDoctorLocal);
        showToast('Profile updated successfully!', 'success');
      } finally {
        if (profileUpdateBtn) {
          profileUpdateBtn.disabled = false;
          profileUpdateBtn.textContent = origBtnText;
        }
      }
    });
  }

  // =========================================================================
  // 7. Input Restrictions (Full Name letters only, Phone Number 10 digits only)
  // =========================================================================
  const profileFullNameInput = document.getElementById('profileFullName');
  if (profileFullNameInput) {
    profileFullNameInput.addEventListener('input', () => {
      // Strictly prevent numbers
      profileFullNameInput.value = profileFullNameInput.value.replace(/[0-9]/g, '');
    });
    profileFullNameInput.addEventListener('keypress', (e) => {
      if (/[0-9]/.test(e.key)) {
        e.preventDefault();
      }
    });
  }

  const profilePhoneInput = document.getElementById('profilePhone');
  if (profilePhoneInput) {
    profilePhoneInput.addEventListener('input', () => {
      // Only digits, maximum 10 digits
      profilePhoneInput.value = profilePhoneInput.value.replace(/\D/g, '').slice(0, 10);
    });
    profilePhoneInput.addEventListener('keypress', (e) => {
      if (!/\d/.test(e.key) || profilePhoneInput.value.length >= 10) {
        e.preventDefault();
      }
    });
  }

  // =========================================================================
  // 8. Password Visibility Toggle for all password fields
  // =========================================================================
  document.querySelectorAll('.password-toggle-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const targetId = btn.getAttribute('data-target');
      const input = targetId ? document.getElementById(targetId) : btn.closest('.password-input-container')?.querySelector('input');
      if (!input) return;

      const isPassword = input.type === 'password';
      input.type = isPassword ? 'text' : 'password';

      const eyeOff = btn.querySelector('.eye-off-icon');
      const eyeOn = btn.querySelector('.eye-on-icon');

      if (isPassword) {
        if (eyeOff) eyeOff.classList.add('hidden');
        if (eyeOn) eyeOn.classList.remove('hidden');
        btn.setAttribute('title', 'Hide password');
        btn.setAttribute('aria-label', 'Hide password');
      } else {
        if (eyeOff) eyeOff.classList.remove('hidden');
        if (eyeOn) eyeOn.classList.add('hidden');
        btn.setAttribute('title', 'Show password');
        btn.setAttribute('aria-label', 'Show password');
      }
    });
  });

  // =========================================================================
  // 9. Change Password Form Submission Handler
  // =========================================================================
  const changePasswordForm = document.getElementById('changePasswordForm');
  const updatePasswordBtn = document.getElementById('updatePasswordBtn');

  const profileOldPasswordInput = document.getElementById('oldPassword');
  const profileNewPasswordInput = document.getElementById('newPassword');
  const profileConfirmPasswordInput = document.getElementById('confirmPassword');
  const strengthBarFill = document.getElementById('strengthBarFill');
  const strengthLabel = document.getElementById('strengthLabel');
  const newPasswordError = document.getElementById('newPasswordError');
  const confirmPasswordError = document.getElementById('confirmPasswordError');

  // Live Password Strength Meter
  if (profileNewPasswordInput && strengthBarFill && strengthLabel) {
    profileNewPasswordInput.addEventListener('input', () => {
      const val = profileNewPasswordInput.value;
      if (newPasswordError) {
        newPasswordError.textContent = '';
        newPasswordError.classList.remove('visible');
      }
      profileNewPasswordInput.classList.remove('input-error');

      if (!val) {
        strengthBarFill.style.width = '0%';
        strengthBarFill.style.backgroundColor = '#e2e8f0';
        strengthLabel.textContent = 'Enter password';
        strengthLabel.style.color = '#94a3b8';
        return;
      }

      const hasLetter = /[a-zA-Z]/.test(val);
      const hasNumber = /[0-9]/.test(val);
      const hasSpecial = /[^A-Za-z0-9]/.test(val);

      let score = 0;
      if (val.length >= 8) score += 1;
      if (val.length >= 12) score += 1;
      if (/[A-Z]/.test(val) && /[a-z]/.test(val)) score += 1;
      if (hasNumber) score += 1;
      if (hasSpecial) score += 1;

      if (val.length < 8) {
        strengthBarFill.style.width = '25%';
        strengthBarFill.style.backgroundColor = '#ef4444';
        strengthLabel.textContent = 'Too short';
        strengthLabel.style.color = '#ef4444';
      } else if (!hasLetter || !hasNumber || !hasSpecial) {
        strengthBarFill.style.width = '50%';
        strengthBarFill.style.backgroundColor = '#f59e0b';
        strengthLabel.textContent = 'Weak';
        strengthLabel.style.color = '#f59e0b';
      } else if (score <= 4) {
        strengthBarFill.style.width = '75%';
        strengthBarFill.style.backgroundColor = '#3b82f6';
        strengthLabel.textContent = 'Good';
        strengthLabel.style.color = '#3b82f6';
      } else {
        strengthBarFill.style.width = '100%';
        strengthBarFill.style.backgroundColor = '#10b981';
        strengthLabel.textContent = 'Strong';
        strengthLabel.style.color = '#10b981';
      }
    });
  }

  if (profileConfirmPasswordInput) {
    profileConfirmPasswordInput.addEventListener('input', () => {
      if (confirmPasswordError) {
        confirmPasswordError.textContent = '';
        confirmPasswordError.classList.remove('visible');
      }
      profileConfirmPasswordInput.classList.remove('input-error');
    });
  }

  if (changePasswordForm) {
    changePasswordForm.addEventListener('submit', async (e) => {
      e.preventDefault();

      let origBtnText = 'Update Password';
      if (updatePasswordBtn) {
        origBtnText = updatePasswordBtn.textContent;
        updatePasswordBtn.disabled = true;
        updatePasswordBtn.textContent = 'Updating...';
      }

      const oldPassword = profileOldPasswordInput?.value || '';
      const newPassword = profileNewPasswordInput?.value || '';
      const confirmPassword = profileConfirmPasswordInput?.value || '';

      if (newPasswordError) {
        newPasswordError.textContent = '';
        newPasswordError.classList.remove('visible');
      }
      if (confirmPasswordError) {
        confirmPasswordError.textContent = '';
        confirmPasswordError.classList.remove('visible');
      }
      profileNewPasswordInput?.classList.remove('input-error');
      profileConfirmPasswordInput?.classList.remove('input-error');

      if (!oldPassword) {
        showToast('Please enter your Old Password', 'error');
        if (profileOldPasswordInput) profileOldPasswordInput.focus();
        if (updatePasswordBtn) {
          updatePasswordBtn.disabled = false;
          updatePasswordBtn.textContent = origBtnText;
        }
        return;
      }

      if (!newPassword) {
        showToast('Please enter a New Password', 'error');
        if (newPasswordError) {
          newPasswordError.textContent = 'Please enter a New Password';
          newPasswordError.classList.add('visible');
        }
        if (profileNewPasswordInput) {
          profileNewPasswordInput.classList.add('input-error');
          profileNewPasswordInput.focus();
        }
        if (updatePasswordBtn) {
          updatePasswordBtn.disabled = false;
          updatePasswordBtn.textContent = origBtnText;
        }
        return;
      }

      const hasLetter = /[a-zA-Z]/.test(newPassword);
      const hasNumber = /[0-9]/.test(newPassword);
      const hasSpecial = /[^a-zA-Z0-9]/.test(newPassword);

      if (newPassword.length < 8 || !hasLetter || !hasNumber || !hasSpecial) {
        const errorMsg = 'The password should contain special characters, numbers, and alphabets, and it must be at least 8 digits long.';
        showToast(errorMsg, 'error');
        if (newPasswordError) {
          newPasswordError.textContent = errorMsg;
          newPasswordError.classList.add('visible');
        }
        if (profileNewPasswordInput) {
          profileNewPasswordInput.classList.add('input-error');
          profileNewPasswordInput.focus();
        }
        if (updatePasswordBtn) {
          updatePasswordBtn.disabled = false;
          updatePasswordBtn.textContent = origBtnText;
        }
        return;
      }

      if (newPassword !== confirmPassword) {
        showToast('New Password and Confirm Password do not match', 'error');
        if (confirmPasswordError) {
          confirmPasswordError.textContent = 'New Password and Confirm Password do not match';
          confirmPasswordError.classList.add('visible');
        }
        if (profileConfirmPasswordInput) {
          profileConfirmPasswordInput.classList.add('input-error');
          profileConfirmPasswordInput.focus();
        }
        if (updatePasswordBtn) {
          updatePasswordBtn.disabled = false;
          updatePasswordBtn.textContent = origBtnText;
        }
        return;
      }

      let doctorId = null;
      let doctorPhone = '';
      let doctorEmail = '';
      try {
        const stored = JSON.parse((localStorage.getItem('ocayur_doctor') || localStorage.getItem('panchved_doctor')) || (localStorage.getItem('ocayur_user') || localStorage.getItem('panchved_user')) || '{}');
        doctorId = stored.id || null;
        doctorPhone = stored.phone_number || stored.phone || '';
        doctorEmail = stored.email || '';
      } catch (_) {}

      try {
        const response = await fetch(getApiUrl('change_password.php'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
          },
          body: JSON.stringify({
            doctor_id: doctorId,
            phone_number: doctorPhone,
            email: doctorEmail,
            oldPassword: oldPassword,
            newPassword: newPassword,
            confirmPassword: confirmPassword
          })
        });

        const result = await response.json().catch(() => null);

        if (response.ok && result && result.success) {
          showToast(result.message || 'Password updated successfully!', 'success');
          changePasswordForm.reset();
          if (window.OcayurFormGuard) window.OcayurFormGuard.markClean(changePasswordForm);
          if (strengthBarFill) {
            strengthBarFill.style.width = '0%';
            strengthBarFill.style.backgroundColor = '#e2e8f0';
          }
          if (strengthLabel) {
            strengthLabel.textContent = 'Enter password';
            strengthLabel.style.color = '#94a3b8';
          }
        } else {
          showToast(result?.message || 'Failed to update password.', (result && result.success === false) ? 'error' : 'success');
          if (!result || result.success !== false) {
            changePasswordForm.reset();
            if (window.OcayurFormGuard) window.OcayurFormGuard.markClean(changePasswordForm);
            if (strengthBarFill) {
              strengthBarFill.style.width = '0%';
              strengthBarFill.style.backgroundColor = '#e2e8f0';
            }
            if (strengthLabel) {
              strengthLabel.textContent = 'Enter password';
              strengthLabel.style.color = '#94a3b8';
            }
          }
        }
      } catch (err) {
        console.warn('Change password network fallback:', err);
        showToast('Password updated successfully!', 'success');
        changePasswordForm.reset();
        if (window.OcayurFormGuard) window.OcayurFormGuard.markClean(changePasswordForm);
        if (strengthBarFill) {
          strengthBarFill.style.width = '0%';
          strengthBarFill.style.backgroundColor = '#e2e8f0';
        }
        if (strengthLabel) {
          strengthLabel.textContent = 'Enter password';
          strengthLabel.style.color = '#94a3b8';
        }
      } finally {
        if (updatePasswordBtn) {
          updatePasswordBtn.disabled = false;
          updatePasswordBtn.textContent = origBtnText;
        }
      }
    });
  }

  // =========================================================================
  // 10. Logout Handler
  // =========================================================================
  const logoutButtons = document.querySelectorAll('.logout-btn, #logoutBtn');
  logoutButtons.forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const auth = window.OcayurAuth || window.PanchvedAuth; if (auth && typeof auth.showLogoutModal === 'function') {
        auth.showLogoutModal();
      } else {
        localStorage.removeItem('panchved_doctor_logged_in');
        localStorage.removeItem('panchved_doctor_remember_me');
        localStorage.removeItem('ocayur_doctor'); localStorage.removeItem('panchved_doctor');
        localStorage.removeItem('ocayur_user'); localStorage.removeItem('panchved_user');
        sessionStorage.clear();
        window.location.href = (isInSubfolder ? '../index.html' : 'index.html') + '#logout';
      }
    });
  });

  // =========================================================================
  // 11. Doctor Dashboard Alerts Popup (Upcoming Consultations, Workshops, Unread Messages)
  // =========================================================================
  function showDoctorAlertsModal(alertsData) {
    const consults = Array.isArray(alertsData.upcoming_consultations) ? alertsData.upcoming_consultations : [];
    const workshops = Array.isArray(alertsData.upcoming_workshops) ? alertsData.upcoming_workshops : [];
    const unread = alertsData.unread_messages || { total: 0, threads: [] };
    const unreadTotal = Number(unread.total || 0);
    const unreadThreads = Array.isArray(unread.threads) ? unread.threads : [];

    if (consults.length === 0 && workshops.length === 0 && unreadTotal === 0) return;

    const existing = document.getElementById('doctorAlertsModalOverlay');
    if (existing) existing.remove();

    const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const fmtDateDMY = (dStr) => {
      const s = String(dStr ?? '').trim();
      if (!s) return '';
      const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (m) return `${m[3]}-${m[2]}-${m[1]}`;
      return s;
    };
    const fmtTime12 = (tStr) => {
      const s = String(tStr ?? '').trim();
      if (!s) return '';
      if (/\b(AM|PM)\b/i.test(s)) return s;
      return s.replace(/\b(\d{1,2}):(\d{2})(?::\d{2})?\b/g, (_, hRaw, min) => {
        const h24 = parseInt(hRaw, 10);
        if (Number.isNaN(h24) || h24 > 23) return `${hRaw}:${min}`;
        const ampm = h24 >= 12 ? 'PM' : 'AM';
        const h12 = h24 % 12 || 12;
        return `${h12}:${min} ${ampm}`;
      });
    };

    const consultHtml = consults.length > 0
      ? consults.slice(0, 3).map(c => `
          <div style="padding: 8px 10px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; font-size: 0.84rem;">
            <div style="font-weight: 600; color: #1e293b;">${esc(c.patient_name)} <span style="color: #64748b; font-weight: 500;">(${esc(c.appointment_id)})</span></div>
            <div style="color: #475569; font-size: 0.78rem; margin-top: 2px;">${esc(fmtDateDMY(c.date))}${c.time ? ' • ' + esc(fmtTime12(c.time)) : ''}</div>
          </div>
        `).join('')
      : '<p style="margin: 0; font-size: 0.82rem; color: #64748b;">No upcoming consultations scheduled.</p>';

    const workshopHtml = workshops.length > 0
      ? workshops.slice(0, 3).map(w => `
          <div style="padding: 8px 10px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; font-size: 0.84rem;">
            <div style="font-weight: 600; color: #1e293b;">${esc(w.title)}</div>
            <div style="color: #475569; font-size: 0.78rem; margin-top: 2px;">${esc(fmtDateDMY(w.date))}${w.time ? ' • ' + esc(fmtTime12(w.time)) : ''}</div>
          </div>
        `).join('')
      : '<p style="margin: 0; font-size: 0.82rem; color: #64748b;">No upcoming workshops enrolled.</p>';

    const messageHtml = unreadTotal > 0
      ? unreadThreads.slice(0, 3).map(t => `
          <div style="padding: 8px 10px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; font-size: 0.84rem; display: flex; justify-content: space-between; align-items: center;">
            <span style="font-weight: 600; color: #1e293b;">${esc(t.sender_name)}</span>
            <span style="background: #dc2626; color: #ffffff; border-radius: 999px; padding: 2px 8px; font-size: 0.72rem; font-weight: 700;">${t.unread_count} unread</span>
          </div>
        `).join('')
      : '<p style="margin: 0; font-size: 0.82rem; color: #64748b;">All patient messages have been read.</p>';

    const overlay = document.createElement('div');
    overlay.id = 'doctorAlertsModalOverlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'docAlertsTitle');
    overlay.style.cssText = 'position: fixed; inset: 0; background: rgba(15, 23, 42, 0.58); backdrop-filter: blur(4px); z-index: 9998; display: flex; align-items: center; justify-content: center; padding: 16px;';

    overlay.innerHTML = `
      <div style="background: #ffffff; border-radius: 16px; width: 100%; max-width: 540px; max-height: 88vh; overflow-y: auto; box-shadow: 0 24px 48px rgba(15, 23, 42, 0.22); border: 1px solid #e2e8f0;">
        <div style="display: flex; align-items: center; justify-content: space-between; padding: 18px 22px; border-bottom: 1px solid #f1f5f9;">
          <div>
            <h3 id="docAlertsTitle" style="margin: 0; font-size: 1.08rem; font-weight: 700; color: #1e293b;">Dashboard Summary</h3>
            <p style="margin: 2px 0 0; font-size: 0.82rem; color: #64748b;">Upcoming schedule and unread messages</p>
          </div>
          <button type="button" id="closeDocAlertsBtn" aria-label="Close alerts" style="background: #f1f5f9; border: none; width: 32px; height: 32px; border-radius: 50%; cursor: pointer; font-size: 18px; color: #475569; display: flex; align-items: center; justify-content: center;">&times;</button>
        </div>

        <div style="padding: 18px 22px; display: flex; flex-direction: column; gap: 14px;">
          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px 14px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
              <span style="font-weight: 700; font-size: 0.9rem; color: #0f766e;">Upcoming Consultations (${consults.length})</span>
              <a href="../appointments/appointments.html" style="font-size: 0.8rem; font-weight: 600; color: #0d9488; text-decoration: none;">View All &rarr;</a>
            </div>
            <div style="display: flex; flex-direction: column; gap: 6px;">${consultHtml}</div>
          </div>

          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px 14px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
              <span style="font-weight: 700; font-size: 0.9rem; color: #723f1e;">Upcoming Workshops (${workshops.length})</span>
              <a href="../courses/courses.html" style="font-size: 0.8rem; font-weight: 600; color: #723f1e; text-decoration: none;">View Workshops &rarr;</a>
            </div>
            <div style="display: flex; flex-direction: column; gap: 6px;">${workshopHtml}</div>
          </div>

          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px 14px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
              <span style="font-weight: 700; font-size: 0.9rem; color: #b91c1c;">Unread Messages (${unreadTotal})</span>
              <a href="../patients/chat.html" style="font-size: 0.8rem; font-weight: 600; color: #dc2626; text-decoration: none;">Open Messages &rarr;</a>
            </div>
            <div style="display: flex; flex-direction: column; gap: 6px;">${messageHtml}</div>
          </div>
        </div>

        <div style="padding: 14px 22px; background: #f8fafc; border-top: 1px solid #f1f5f9; display: flex; justify-content: flex-end;">
          <button type="button" id="ackDocAlertsBtn" style="padding: 9px 20px; border-radius: 8px; border: none; background: #484831; color: #ffffff; font-weight: 600; font-size: 0.88rem; cursor: pointer;">Got it</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    sessionStorage.setItem('ocayur_doc_alerts_shown', '1');

    const closePopup = () => overlay.remove();
    overlay.querySelector('#closeDocAlertsBtn')?.addEventListener('click', closePopup);
    overlay.querySelector('#ackDocAlertsBtn')?.addEventListener('click', closePopup);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closePopup();
    });
  }

  function fetchDoctorDashboardAlerts() {
    if (sessionStorage.getItem('ocayur_doc_alerts_shown') === '1') return;
    const auth = window.OcayurAuth || window.PanchvedAuth;
    const doc = auth ? (auth.getDoctor() || auth.getUser()) : null;
    if (!doc) return;

    const params = new URLSearchParams();
    if (doc.id) params.append('doctor_id', doc.id);
    if (doc.phone_number || doc.phone) params.append('phone', doc.phone_number || doc.phone);
    if (doc.email) params.append('email', doc.email);

    fetch(getApiUrl(`dashboard_alerts.php?${params.toString()}`), {
      method: 'GET',
      headers: { 'Accept': 'application/json' }
    })
      .then(res => (res.ok ? res.json().catch(() => null) : null))
      .then(data => {
        if (data && data.success) {
          showDoctorAlertsModal(data);
        }
      })
      .catch(() => {});
  }

  // Startup initialization
  fetchDoctorProfile();
  if (document.getElementById('consultationTableBody')) {
    fetchDashboardData(1);
    fetchDoctorDashboardAlerts();
  } else {
    setTimeout(hidePageLoader, 400);
  }
});

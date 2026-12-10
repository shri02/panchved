/**
 * Ocayur / Panchved - Cashfree Web Checkout Helper (Doctor Portal)
 * 
 * Initiates payment with Cashfree by contacting api/cashfree_initiate.php
 * and launching the Cashfree Checkout SDK v3.
 */
(function(window) {
  'use strict';

  function getInitiateEndpoint() {
    const pathname = window.location.pathname || '';
    if (pathname.includes('/courses/')) {
      return '../api/cashfree_initiate.php';
    }
    return 'api/cashfree_initiate.php';
  }

  // Helper to load Cashfree JS SDK v3 dynamically if not already loaded
  function loadCashfreeSDK() {
    return new Promise((resolve, reject) => {
      if (typeof window.Cashfree === 'function') {
        return resolve(window.Cashfree);
      }
      const existingScript = document.querySelector('script[src*="cashfree.com/js/v3/cashfree.js"]');
      if (existingScript) {
        existingScript.addEventListener('load', () => resolve(window.Cashfree));
        existingScript.addEventListener('error', (err) => reject(new Error('Failed to load Cashfree JS SDK')));
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js';
      script.async = true;
      script.onload = () => {
        if (typeof window.Cashfree === 'function') {
          resolve(window.Cashfree);
        } else {
          reject(new Error('Cashfree SDK loaded but Cashfree function not found.'));
        }
      };
      script.onerror = () => reject(new Error('Failed to load Cashfree JS SDK from CDN.'));
      document.head.appendChild(script);
    });
  }

  function getCouponsEndpoint() {
    const pathname = window.location.pathname || '';
    if (pathname.includes('/courses/') || pathname.includes('/dashboard/')) {
      return '../api/coupons.php';
    }
    return 'api/coupons.php';
  }

  let appliedCoupon = null;

  function initCouponWidget() {
    const totalEl = document.getElementById('summaryTotalAmount') || document.getElementById('coursesSummaryTotal');
    if (!totalEl || document.getElementById('ocayurCouponBox')) return;
    const summaryContainer = totalEl.closest('.checkout-card, .checkout-summary-card, .order-summary-card') || totalEl.parentElement?.parentElement;
    if (!summaryContainer) return;

    const parseAmount = (txt) => {
      const n = parseFloat(String(txt || '').replace(/[^0-9.]/g, ''));
      return Number.isFinite(n) ? n : 0;
    };

    const box = document.createElement('div');
    box.id = 'ocayurCouponBox';
    box.style.cssText = 'margin: 12px 0; padding: 12px; background: #faf6ee; border: 1px dashed #d6cbb8; border-radius: 10px;';
    box.innerHTML = `
      <div style="font-size: 0.8rem; font-weight: 700; color: #5c3a1e; margin-bottom: 6px;">Have a Coupon Code?</div>
      <div style="display: flex; gap: 8px;">
        <input type="text" id="ocayurCouponInput" placeholder="Enter coupon code" style="flex: 1; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 7px; font-size: 0.84rem; text-transform: uppercase;" />
        <button type="button" id="ocayurApplyCouponBtn" style="padding: 8px 14px; border-radius: 7px; border: none; background: #484831; color: #fff; font-weight: 600; font-size: 0.82rem; cursor: pointer;">Apply</button>
      </div>
      <div id="ocayurCouponMsg" style="font-size: 0.78rem; margin-top: 6px; display: none;"></div>
    `;

    const totalRow = totalEl.closest('.summary-total-row, .checkout-total-row') || totalEl.parentElement;
    if (totalRow && totalRow.parentElement) {
      totalRow.parentElement.insertBefore(box, totalRow);
    } else {
      summaryContainer.appendChild(box);
    }

    const input = box.querySelector('#ocayurCouponInput');
    const applyBtn = box.querySelector('#ocayurApplyCouponBtn');
    const msgEl = box.querySelector('#ocayurCouponMsg');

    const resetCoupon = () => {
      if (appliedCoupon) {
        totalEl.textContent = `₹${appliedCoupon.original_amount.toFixed(2)}`;
      }
      appliedCoupon = null;
      if (input) input.disabled = false;
      if (applyBtn) applyBtn.textContent = 'Apply';
      if (msgEl) msgEl.style.display = 'none';
    };

    applyBtn.addEventListener('click', async () => {
      if (appliedCoupon) {
        input.value = '';
        resetCoupon();
        return;
      }
      const code = (input.value || '').trim().toUpperCase();
      const baseAmount = parseAmount(totalEl.textContent);
      if (!code) {
        msgEl.textContent = 'Please enter a coupon code.';
        msgEl.style.color = '#dc2626';
        msgEl.style.display = 'block';
        return;
      }
      applyBtn.disabled = true;
      applyBtn.textContent = '...';
      try {
        let userId = 0;
        try {
          const doc = JSON.parse((localStorage.getItem('ocayur_doctor') || localStorage.getItem('panchved_doctor')) || '{}');
          userId = parseInt(doc.id || doc.doctor_id || 0, 10) || 0;
        } catch (_) {}
        const res = await fetch(getCouponsEndpoint(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'validate', code, amount: baseAmount, user_id: userId })
        });
        const data = await res.json();
        if (data.success && data.coupon) {
          appliedCoupon = data.coupon;
          totalEl.textContent = `₹${Number(data.coupon.final_amount).toFixed(2)}`;
          input.disabled = true;
          applyBtn.textContent = 'Remove';
          msgEl.textContent = `${data.message} (Discount: -₹${Number(data.coupon.discount_amount).toFixed(2)})`;
          msgEl.style.color = '#15803d';
          msgEl.style.display = 'block';
        } else {
          msgEl.textContent = data.message || 'Invalid coupon code.';
          msgEl.style.color = '#dc2626';
          msgEl.style.display = 'block';
        }
      } catch (e) {
        msgEl.textContent = 'Unable to validate coupon right now.';
        msgEl.style.color = '#dc2626';
        msgEl.style.display = 'block';
      } finally {
        applyBtn.disabled = false;
        if (!appliedCoupon) applyBtn.textContent = 'Apply';
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCouponWidget);
  } else {
    initCouponWidget();
  }

  const CashfreeCheckout = {
    /**
     * Process checkout with Cashfree Payment Gateway
     * @param {Object} payload - { service_type, workshop_id, workshop_title, amount, doctor_id, doctor_name, doctor_email, doctor_phone }
     * @param {Object} options - { redirectTarget: '_self' | '_modal' }
     * @returns {Promise<{ redirected: boolean, order_id: string }>}
     */
    async processPayment(payload, options = {}) {
      if (!payload || !payload.amount) {
        throw new Error('Payment amount and details are required.');
      }

      const effectiveAmount = appliedCoupon ? Number(appliedCoupon.final_amount) : Number(payload.amount);

      // Developer / 100% Free Bypass Coupon: skip payment gateway and complete booking
      if (appliedCoupon && (appliedCoupon.is_free_bypass || effectiveAmount <= 0)) {
        const freeOrderId = 'FREE-' + Date.now();
        await fetch(getCouponsEndpoint(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          keepalive: true,
          body: JSON.stringify({
            action: 'redeem',
            code: appliedCoupon.code,
            amount: appliedCoupon.original_amount,
            user_id: payload.doctor_id || 0,
            user_name: payload.doctor_name || 'Doctor',
            service_type: payload.service_type || 'workshop',
            order_id: freeOrderId
          })
        }).catch(() => {});
        return { redirected: false, free_bypass: true, order_id: freeOrderId };
      }

      // Add client origin for dynamic callback URL construction
      const fullPayload = {
        ...payload,
        amount: effectiveAmount > 0 ? effectiveAmount : 1,
        coupon_code: appliedCoupon ? appliedCoupon.code : undefined,
        discount_amount: appliedCoupon ? appliedCoupon.discount_amount : undefined,
        client_origin: window.location.origin
      };

      const endpoint = getInitiateEndpoint();

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest'
        },
        body: JSON.stringify(fullPayload)
      });

      const data = await res.json().catch(() => null);

      if (!res.ok || !data || !data.success) {
        const errorMsg = data && data.message ? data.message : 'Failed to initiate Cashfree payment gateway.';
        const err = new Error(errorMsg);
        err.data = data;
        throw err;
      }

      const { payment_session_id, order_id, cf_environment } = data;
      if (!payment_session_id) {
        throw new Error('Invalid payment session received from server.');
      }

      if (appliedCoupon) {
        fetch(getCouponsEndpoint(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          keepalive: true,
          body: JSON.stringify({
            action: 'redeem',
            code: appliedCoupon.code,
            amount: appliedCoupon.original_amount,
            user_id: payload.doctor_id || 0,
            user_name: payload.doctor_name || 'Doctor',
            service_type: payload.service_type || 'workshop',
            order_id: order_id || ''
          })
        }).catch(() => {});
      }

      // Load SDK
      const CashfreeInit = await loadCashfreeSDK();

      // Initialize Cashfree instance with appropriate mode (sandbox / production)
      const isProd = (cf_environment === 'production' || cf_environment === 'prod');
      const cashfreeInstance = CashfreeInit({
        mode: isProd ? 'production' : 'sandbox'
      });

      // Checkout options: _self redirects browser to Cashfree payment page and then returns to return_url
      const redirectTarget = options.redirectTarget || '_self';

      cashfreeInstance.checkout({
        paymentSessionId: payment_session_id,
        redirectTarget: redirectTarget
      });

      return { redirected: true, order_id: order_id };
    }
  };

  window.CashfreeCheckout = CashfreeCheckout;
  // Backward compatibility alias for any existing code calling PayUCheckout
  window.PayUCheckout = CashfreeCheckout;
})(window);

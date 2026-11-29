'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(process.env.MOBILE_CHECKOUT_SOURCE || path.join(__dirname, '../app.js'), 'utf8');
const start = source.indexOf('async function startMobileRazorpayPayment(');
const end = source.indexOf('\nasync function verifyRazorpayPayment(', start);
assert.ok(start >= 0 && end > start);

function browser(orderId) {
  const instances = [];
  const verifications = [];
  const state = { mobilePayment: {
    checkout: { key: 'rzp_test_mock', orderId, amount: 500, currency: 'INR', prefill: { contact: '', email: '' } },
    job: { jobId: 'JOB-mock' }, completed: false, loading: false
  } };
  const context = vm.createContext({
    state, BACKEND_URL: 'https://api.example.test', render() {},
    loadRazorpayCheckout: async () => {},
    verifyRazorpayPayment: async (response, options) => { verifications.push({ response, options }); },
    window: { Razorpay: class {
      constructor(options) { this.options = options; this.opens = 0; instances.push(this); }
      on() {}
      open() { this.opens++; }
    } }
  });
  vm.runInContext(source.slice(start, end), context);
  return { context, state, instances, verifications };
}

test('each fresh print order requests optional contact/email without inventing or retaining customer details', async () => {
  for (const orderId of ['order_first', 'order_next']) {
    const b = browser(orderId);
    await b.context.startMobileRazorpayPayment();
    assert.equal(b.instances.length, 1);
    const options = b.instances[0].options;
    assert.equal(options.order_id, orderId);
    assert.equal(options.amount, 500);
    assert.equal(options.currency, 'INR');
    assert.equal(options.hidden.contact, true);
    assert.equal(options.hidden.email, true);
    assert.equal(options.prefill.contact, '');
    assert.equal(options.prefill.email, '');
    assert.equal(options.customer_id, undefined);
    assert.equal(options.remember_customer, undefined);
  }
});

test('opening checkout is single-flight and contact settings do not bypass server verification', async () => {
  const b = browser('order_mock');
  await Promise.all([b.context.startMobileRazorpayPayment(), b.context.startMobileRazorpayPayment()]);
  assert.equal(b.instances.length, 1);
  assert.equal(b.state.mobilePayment.completed, false);
  const response = { razorpay_order_id: 'order_mock', razorpay_payment_id: 'pay_mock', razorpay_signature: 'mock-signature' };
  await b.instances[0].options.handler(response);
  assert.equal(b.verifications.length, 1);
  assert.equal(b.verifications[0].response, response);
  assert.equal(b.verifications[0].options.updateKiosk, false);
  assert.equal(b.verifications[0].options.jobId, 'JOB-mock');
  assert.equal(b.state.mobilePayment.completed, true);
  await b.context.startMobileRazorpayPayment();
  assert.equal(b.instances.length, 1);
});

test('verification failure never marks the payment complete', async () => {
  const b = browser('order_mock');
  b.context.verifyRazorpayPayment = async () => { throw new Error('Server verification unavailable'); };
  await b.context.startMobileRazorpayPayment();
  await b.instances[0].options.handler({});
  assert.equal(b.state.mobilePayment.completed, false);
  assert.equal(b.state.mobilePayment.status, 'Failed');
});

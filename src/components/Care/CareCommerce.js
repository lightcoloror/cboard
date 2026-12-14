import React, { useEffect, useRef, useState } from 'react';
import { connect } from 'react-redux';
import qrcode from 'qrcode-generator';

const endpoint = '/care/commerce';
const money = amount => `¥${(amount / 100).toFixed(2)}`;
const when = value => new Date(value).toLocaleString('zh-CN');
const native = order => order.channel === 'native_fixture';
const orderStatus = order => {
  if (order.status === 'refunded') return '已退款';
  if (order.status === 'pending') return '待模拟付款';
  if (order.nativeRefundPending) return '模拟退款处理中';
  return order.period.startsAt > Date.now() ? '已续购，待生效' : '已开通';
};

function CommerceWorkspace({ runtime, ui, admin }) {
  const { Button } = ui;
  const [families, setFamilies] = useState([]);
  const [familyId, setFamilyId] = useState('');
  const [view, setView] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [checkout, setCheckout] = useState(null);
  const mounted = useRef(true);
  const running = useRef(false);
  const draftId = useRef(null);

  function run(action) {
    if (running.current) return;
    const before = runtime.identity();
    const current = () => {
      const session = runtime.identity();
      return (
        mounted.current &&
        session?.id === before?.id &&
        session?.token === before?.token
      );
    };
    running.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    return action(current)
      .catch(failure => {
        if (!current()) return;
        const code = failure.data?.code;
        if (code === 'COMMERCE_REFUND_REVIEW') {
          setError('该单需人工核对。请检查期限、点数使用、冻结或后续订单。');
        } else if (code === 'CARE_COMMERCE_DISABLED') {
          setError('当前环境未启用模拟支付。');
        } else if (code === 'CARE_NATIVE_NOTICE_PENDING') {
          setError('模拟渠道已记录结果，系统将继续补查。');
        } else if (code === 'TRIAL_PENDING_ACTIVATION') {
          setError('试用开通尚未完成，请先在家庭中重试领取。');
        } else {
          setError('暂时无法确认操作结果，请刷新订单核对。');
        }
      })
      .finally(() => {
        running.current = false;
        if (mounted.current) setBusy(false);
      });
  }

  async function load(id, current) {
    const route = admin
      ? `${endpoint}/admin/orders`
      : `${endpoint}?familyId=${encodeURIComponent(id)}`;
    const reply = await runtime.request(route, 'GET');
    if (!Array.isArray(reply.orders))
      throw new Error('Malformed commerce response');
    if (current()) setView(reply);
  }

  useEffect(() => {
    mounted.current = true;
    void run(async current => {
      if (admin) return load('', current);
      const choices = await runtime.request('/care/families', 'GET');
      if (!Array.isArray(choices) || !current()) return;
      setFamilies(choices);
      const id = choices[0]?.id || '';
      setFamilyId(id);
      if (id) await load(id, current);
    });
    return () => {
      mounted.current = false;
    };
    // The workspace is keyed by the signed-in account and admin role.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function switchFamily(id) {
    setFamilyId(id);
    setView(null);
    setCheckout(null);
    draftId.current = null;
    void run(current => load(id, current));
  }

  function changeOrder(action, orderId) {
    void run(async current => {
      const routes = { refund: '/admin/refund', pay: '/pay', create: '/orders',
        checkout: '/native', nativePay: '/native', nativeRefund: '/admin/native/refund',
        nativeRefundSuccess: '/admin/native/refund' };
      const nativeActions = { checkout: 'checkout', nativePay: 'pay',
        nativeRefund: 'request', nativeRefundSuccess: 'succeed' };
      let body = { orderId };
      if (action === 'create') {
        if (!draftId.current) draftId.current = await runtime.newId();
        body = { familyId, requestId: draftId.current };
      } else if (nativeActions[action]) {
        body.action = nativeActions[action];
      }
      if (
        ['refund', 'nativeRefund', 'nativeRefundSuccess'].includes(action) &&
        !(await runtime.confirm(action === 'nativeRefund'
          ? '确认申请该订单的模拟退款？' : '确认模拟退款并冲销该订单权益？'))
      )
        return;
      if (!current()) return;
      const result = await runtime.request(endpoint + routes[action], 'POST', body);
      if (!current()) return;
      if (action === 'checkout') {
        if (!result.simulation || result.codeUrl !== `https://native-fixture.invalid/tuyujia/${orderId}`) {
          throw new Error('Invalid simulated checkout');
        }
        const qr = qrcode(0, 'M');
        qr.addData(result.codeUrl);
        qr.make();
        setCheckout({ orderId, image: qr.createDataURL(4, 16) });
        return;
      }
      if (action === 'nativePay') setCheckout(null);
      if (action === 'create') draftId.current = null;
      setNotice(
        {
          create: '模拟订单已创建。',
          pay: '模拟付款已入账。',
          nativePay: '模拟付款已确认。',
          refund: '模拟退款和权益冲销已完成。',
          nativeRefund: '已提交模拟退款，等待模拟渠道结果。',
          nativeRefundSuccess: '模拟退款和权益冲销已完成。'
        }[action]
      );
      await load(familyId, current);
    });
  }

  const orders = view?.orders || [];
  const pendingNative = orders.some(order => native(order) &&
    (order.status === 'pending' || order.nativeRefundPending));
  useEffect(() => {
    if (!pendingNative) return;
    let active = true;
    const expected = runtime.identity();
    const timer = setInterval(() => {
      if (running.current) return;
      void load(familyId, () => {
        const session = runtime.identity();
        return active && !running.current && session?.id === expected?.id && session?.token === expected?.token;
      }).catch(() => {});
    }, 5000);
    return () => { active = false; clearInterval(timer); };
    // Scope passive refreshes to the visible family and signed-in session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingNative, familyId, admin, runtime]);
  const sold =
    view?.subscription?.state === 'active' &&
    orders.some(order => order.status === 'paid');
  return (
    <section aria-label={admin ? '模拟订单管理' : '套餐与订单'}>
      <p>隔离沙盒 · 模拟付款与退款</p>
      {!admin && families.length > 0 && (
        <label>
          家庭
          <select
            value={familyId}
            disabled={busy}
            onChange={event => switchFamily(event.target.value)}
          >
            {families.map(family => (
              <option key={family.id} value={family.id}>
                {family.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {!admin && !busy && !error && families.length === 0 && (
        <p>请先在家庭协作中创建家庭。</p>
      )}
      {!admin && view && (
        <>
          <h3>家庭套餐 · {view.plan.days} 天</h3>
          <p>
            {money(view.plan.amountFen)} · {view.plan.points} 点
          </p>
          <p>
            当前可用点数 <strong>{view.availablePoints}</strong> 点
          </p>
          <p>
            订阅到期{' '}
            {view.subscription.expiresAt
              ? when(view.subscription.expiresAt)
              : '尚未开通'}
          </p>
          <Button
            type="button"
            disabled={busy || orders.some(order => order.status === 'pending')}
            onClick={() => changeOrder('create')}
          >
            {sold ? '创建续购订单' : '创建首购订单'}
          </Button>
        </>
      )}
      {(admin || familyId) && (
        <Button
          type="button"
          disabled={busy}
          onClick={() => void run(current => load(familyId, current))}
        >
          刷新订单
        </Button>
      )}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {busy && <p role="status">正在处理…</p>}
      {view && orders.length === 0 && <p>暂无订单。</p>}
      {orders.length > 0 && (
        <ul aria-label="订单列表">
          {orders.map(order => (
            <li key={order.id}>
              <p>
                <strong>{orderStatus(order)}</strong> ·{' '}
                {money(order.plan.amountFen)} · {order.plan.points} 点
              </p>
              <p>
                订单 <code>{order.id}</code>
              </p>
              {order.period && (
                <p>
                  本单周期 {when(order.period.startsAt)} 至{' '}
                  {when(order.period.expiresAt)}
                </p>
              )}
              {order.reversal && <p>已冲销 {order.reversal.points} 点</p>}
              {!admin && order.status === 'pending' && native(order) && (
                checkout?.orderId === order.id ? (
                  <section aria-label="微信 Native 模拟收银台">
                    <h4>微信 Native 模拟收银台</h4>
                    <p>此二维码仅用于模拟。请点击下方按钮确认模拟付款。</p>
                    <img src={checkout.image} alt="微信 Native 模拟付款二维码" />
                    <Button type="button" disabled={busy}
                      onClick={() => changeOrder('nativePay', order.id)}>
                      确认模拟付款
                    </Button>
                  </section>
                ) : (
                  <Button type="button" disabled={busy}
                    onClick={() => changeOrder('checkout', order.id)}>
                    打开微信 Native 模拟收银台
                  </Button>
                )
              )}
              {!admin && order.status === 'pending' && !native(order) && (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => changeOrder('pay', order.id)}
                >
                  确认模拟付款
                </Button>
              )}
              {admin && order.status === 'paid' && native(order) && (
                <Button type="button" disabled={busy}
                  onClick={() => changeOrder(order.nativeRefundPending ? 'nativeRefundSuccess' : 'nativeRefund', order.id)}>
                  {order.nativeRefundPending ? '模拟渠道退款成功' : '申请 Native 模拟退款'}
                </Button>
              )}
              {admin && order.status === 'paid' && !native(order) && (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => changeOrder('refund', order.id)}
                >
                  模拟退款
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Entry({ runtime, ui, accountId, admin }) {
  const [open, setOpen] = useState(false);
  if (!accountId) return null;
  const { Box, Button } = ui;
  return (
    <Box>
      <Button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {admin ? '运营 · 模拟订单' : '套餐与订单'}
      </Button>
      {open && (
        <CommerceWorkspace
          key={`${accountId}:${admin}`}
          runtime={runtime}
          ui={ui}
          admin={admin}
        />
      )}
    </Box>
  );
}

export default connect(state => {
  const user = state.app.userData;
  return {
    accountId: user?.authToken ? user.id || user._id : null,
    admin: user?.role === 'admin'
  };
})(Entry);

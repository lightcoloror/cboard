import React, { useCallback, useEffect, useRef, useState } from 'react';
import { connect } from 'react-redux';

const endpoint = '/care/trial-requests';
const messages = new Map([
  ['none', '提交后由运营人工审核。'],
  ['pending', '已提交，等待审核。请回来查看进度。'],
  ['approved', '已批准。请由家主在自己的家庭中点击「开通体验」。'],
  ['bound', '资格已绑定家庭。请在家庭中查看开通结果，未完成时可再次领取。'],
  ['expired', '领取期限已过，请联系运营。'],
  ['rejected', '试用申请未通过。'],
  ['revoked', '试用资格已撤销。']
]);

function TrialRequest({ runtime, ui }) {
  const { Box, Button } = ui;
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const mounted = useRef(false);
  const read = useCallback(
    async (method = 'GET') => {
      const session = runtime.identity();
      if (!session) return;
      const current = () => {
        const active = runtime.identity();
        return (
          mounted.current &&
          active?.id === session.id &&
          active?.token === session.token
        );
      };
      setBusy(true);
      setError('');
      try {
        const reply = await runtime.request(
          endpoint,
          method,
          method === 'POST' ? {} : undefined
        );
        if (!messages.has(reply.status))
          throw new Error('Invalid trial request status');
        if (current()) setResult(reply);
      } catch (failure) {
        if (current()) {
          setResult(null);
          setError(
            failure.data?.code === 'CARE_TRIAL_DISABLED'
              ? '当前环境未开放试用。'
              : '暂时无法确认申请状态，请刷新查看。'
          );
        }
      } finally {
        if (current()) setBusy(false);
      }
    },
    [runtime]
  );
  useEffect(
    () => {
      mounted.current = true;
      void read();
      return () => {
        mounted.current = false;
      };
    },
    [read]
  );
  return (
    <Box>
      <section aria-labelledby="care-trial-request-title">
        <h2 id="care-trial-request-title">申请图语家试用</h2>
        {busy && <p role="status">正在查看申请状态…</p>}
        {error && <p role="alert">{error}</p>}
        {result && <p role="status">{messages.get(result.status)}</p>}
        {result?.status === 'none' && (
          <Button
            type="button"
            disabled={busy}
            onClick={() => void read('POST')}
          >
            提交试用申请
          </Button>
        )}
        {result?.status === 'approved' && (
          <p>
            领取截止 {new Date(result.claimUntil).toLocaleString('zh-CN')}{' '}
            <a href="#care-family-workspace">前往家庭领取</a>
          </p>
        )}
        <Button type="button" disabled={busy} onClick={() => void read()}>
          刷新申请状态
        </Button>
      </section>
    </Box>
  );
}

function RequestEntry({ accountId, isAdmin, runtime, ui }) {
  if (isAdmin) return null;
  if (accountId)
    return <TrialRequest key={accountId} runtime={runtime} ui={ui} />;
  const { Box, Button } = ui;
  return (
    <Box>
      <h2>申请图语家试用</h2>
      <p>
        请先注册并完成邮箱验证。登录后，从设置打开「患者档案与家庭协作」，进入试用申请。
      </p>
      <Button type="button" onClick={runtime.openAccount}>
        注册或登录
      </Button>
    </Box>
  );
}

export default connect(state => {
  const user = state.app.userData;
  return {
    accountId: user?.authToken ? user.id || user._id : null,
    isAdmin: Boolean(user?.authToken && user.role === 'admin')
  };
})(RequestEntry);

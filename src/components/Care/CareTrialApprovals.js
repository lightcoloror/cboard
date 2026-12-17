import React, { useEffect, useRef, useState } from 'react';
import { connect } from 'react-redux';

const endpoint = '/care/trial-approvals';
const statuses = {
  approved: '待领取',
  bound: '已绑定家庭',
  expired: '已过期',
  revoked: '已撤销',
  rejected: '未通过'
};
const errors = {
  CARE_TRIAL_DISABLED: '当前环境未启用试用审批。',
  INVALID_TRIAL_APPROVAL: '请核对账号信息和领取期限。',
  TRIAL_ACCOUNT_NOT_FOUND: '未找到该账号，请先让申请人注册。',
  TRIAL_ACCOUNT_AMBIGUOUS: '匹配到了多个账号，请改用账号 ID。',
  TRIAL_APPROVAL_ALREADY_BOUND: '该资格已绑定家庭，请刷新列表查看最新状态。',
  TRIAL_APPROVAL_NOT_FOUND: '未找到该审批记录，请刷新列表。',
  RETRY_CONCURRENT_CHANGE: '审批记录已变化，请刷新列表后再操作。',
  TRIAL_REQUEST_CHANGED: '申请已处理或发生变化，请刷新列表。',
  USER_ACCESS_FORBIDDEN: '当前账号没有运营审批权限。'
};

export function CareTrialApprovals({ runtime, ui }) {
  const { Box, Button } = ui;
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(null);
  const [lookup, setLookup] = useState('email');
  const [identifier, setIdentifier] = useState('');
  const [days, setDays] = useState('7');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const pending = items?.filter(item => item.status === 'pending') || [];
  const recent = items?.filter(item => item.status !== 'pending') || [];
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function run(action) {
    const session = runtime.identity();
    const current = () => {
      const active = runtime.identity();
      return (
        mounted.current &&
        active?.id === session?.id &&
        active?.token === session?.token
      );
    };
    setBusy(true);
    setError('');
    setNotice('');
    return action(current)
      .catch(failure => {
        if (!current()) return;
        if (failure.status === 403) setItems(null);
        const code = failure.data?.code || failure.message;
        setError(
          Object.prototype.hasOwnProperty.call(errors, code)
            ? errors[code]
            : '操作结果暂不可确认，请刷新列表核对。'
        );
      })
      .finally(() => {
        if (mounted.current) setBusy(false);
      });
  }

  async function refresh(current) {
    const result = await runtime.request(endpoint, 'GET');
    if (!Array.isArray(result.items)) throw new Error('Invalid approval list');
    if (current()) setItems(result.items);
  }

  async function record(saved, current) {
    if (!current()) return;
    setNotice(saved);
    try {
      await refresh(current);
    } catch (failure) {
      if (!current()) return;
      setItems(null);
      setError('操作已保存，审批列表暂未更新。请刷新列表。');
    }
  }

  function approve(event) {
    event.preventDefault();
    const value = identifier.trim();
    const validDays = Number(days);
    if (!value || !Number.isSafeInteger(validDays) || validDays < 1) {
      setError(errors.INVALID_TRIAL_APPROVAL);
      return;
    }
    void run(async current => {
      await runtime.request(endpoint, 'POST', {
        action: 'approve',
        [lookup]: value,
        validDays
      });
      if (current()) setIdentifier('');
      await record('已批准。请让申请人登录后由家主领取。', current);
    });
  }

  function revoke(item) {
    void run(async current => {
      if (
        !(await runtime.confirm('撤销这条尚未领取的试用资格？')) ||
        !current()
      )
        return;
      await runtime.request(endpoint, 'POST', {
        action: 'revoke',
        accountId: item.accountId
      });
      await record('已撤销试用资格。', current);
    });
  }

  function decideRequest(item, approved) {
    const validDays = Number(days);
    if (approved && (!Number.isSafeInteger(validDays) || validDays < 1)) {
      setError(errors.INVALID_TRIAL_APPROVAL);
      return;
    }
    void run(async current => {
      if (!approved && !(await runtime.confirm('将这条试用申请标为未通过？')))
        return;
      if (!current()) return;
      await runtime.request(endpoint, 'POST', {
        action: approved ? 'approve-request' : 'reject-request',
        accountId: item.accountId,
        requestedAt: item.requestedAt,
        ...(approved ? { validDays } : {})
      });
      await record(
        approved ? '已批准。申请人登录后可由家主领取。' : '已标为未通过。',
        current
      );
    });
  }

  return (
    <Box>
      <Button
        type="button"
        aria-expanded={open}
        disabled={busy}
        onClick={() => {
          setOpen(!open);
          if (!open) void run(refresh);
        }}
      >
        运营 · 试用审批
      </Button>
      {open && (
        <section aria-labelledby="care-trial-admin-title">
          <h2 id="care-trial-admin-title">试用审批</h2>
          <label>
            领取期限（天）
            <input
              required
              type="number"
              min="1"
              step="1"
              value={days}
              disabled={busy}
              onChange={event => setDays(event.target.value)}
            />
          </label>
          <p>领取期限从审批起算。实际试用时长和点数由服务端套餐决定。</p>
          <h3>待审核申请</h3>
          {items && pending.length === 0 && <p>暂无待审核申请。</p>}
          {pending.length > 0 && (
            <ul aria-label="待审核申请">
              {pending.map(item => (
                <li key={item.accountId}>
                  <strong>{item.emailHint || item.accountId}</strong>
                  {' · '}
                  申请于 {new Date(item.requestedAt).toLocaleString('zh-CN')}
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={() => decideRequest(item, true)}
                  >
                    批准该申请
                  </Button>
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={() => decideRequest(item, false)}
                  >
                    标为未通过
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <h3>手动批准已注册账号</h3>
          <form onSubmit={approve}>
            <fieldset disabled={busy || items === null}>
              <label>
                查找方式
                <select
                  value={lookup}
                  onChange={event => {
                    setLookup(event.target.value);
                    setIdentifier('');
                  }}
                >
                  <option value="email">邮箱</option>
                  <option value="phone">手机号</option>
                  <option value="accountId">账号 ID</option>
                </select>
              </label>{' '}
              <label>
                申请人账号
                <input
                  required
                  type={lookup === 'email' ? 'email' : 'text'}
                  inputMode={lookup === 'phone' ? 'numeric' : undefined}
                  maxLength={
                    lookup === 'email' ? 254 : lookup === 'phone' ? 11 : 24
                  }
                  autoComplete="off"
                  value={identifier}
                  onChange={event => setIdentifier(event.target.value)}
                />
              </label>{' '}
              <Button type="submit">批准试用</Button>
            </fieldset>
          </form>
          <Button
            type="button"
            disabled={busy}
            onClick={() => void run(refresh)}
          >
            刷新审批列表
          </Button>
          {busy && <p role="status">正在处理…</p>}
          {error && <p role="alert">{error}</p>}
          {notice && <p role="status">{notice}</p>}
          {items?.length === 0 && <p>暂无审批记录。</p>}
          {recent.length > 0 && (
            <ul aria-label="最近审批记录">
              {recent.map(item => (
                <li key={item.accountId}>
                  <strong>{item.emailHint || item.accountId}</strong>
                  {' · '}
                  {Object.prototype.hasOwnProperty.call(statuses, item.status)
                    ? statuses[item.status]
                    : '待核对'}
                  {item.claimUntil != null && (
                    <>
                      {' '}
                      · 领取截止{' '}
                      {new Date(item.claimUntil).toLocaleString('zh-CN')}
                    </>
                  )}
                  {item.status === 'approved' && (
                    <Button
                      type="button"
                      disabled={busy}
                      onClick={() => revoke(item)}
                    >
                      撤销资格
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </Box>
  );
}

function ApprovalEntry({ accountId, runtime, ui }) {
  if (!accountId) return null;
  return <CareTrialApprovals key={accountId} runtime={runtime} ui={ui} />;
}

export default connect(state => {
  const user = state.app.userData;
  return {
    accountId:
      user?.authToken && user.role === 'admin' ? user.id || user._id : null
  };
})(ApprovalEntry);

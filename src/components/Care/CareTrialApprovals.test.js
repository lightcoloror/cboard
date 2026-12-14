import React from 'react';
import ReactDOM from 'react-dom';
import { act, Simulate } from 'react-dom/test-utils';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import ApprovalEntry from './CareTrialApprovals';

const endpoint = '/care/trial-approvals';
const ui = { Box: 'div', Button: 'button' };
const admin = { id: 'operator', role: 'admin', authToken: 'synthetic' };
const row = {
  accountId: '000000000000000000000001',
  emailHint: 't***@example.test',
  claimUntil: 1893456000000,
  status: 'approved'
};

describe('web trial approvals', () => {
  let host, store, runtime;
  const button = label =>
    Array.from(host.querySelectorAll('button')).find(
      node => node.textContent.trim() === label
    );
  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    store = createStore((state = { app: { userData: admin } }, action) =>
      action.type === 'session' ? { app: { userData: action.user } } : state
    );
    runtime = {
      identity: () => {
        const user = store.getState().app.userData;
        return user && { id: user.id, token: user.authToken };
      },
      request: jest.fn(async () => ({ items: [] })),
      confirm: jest.fn(async () => true)
    };
    act(() => {
      ReactDOM.render(
        <Provider store={store}>
          <ApprovalEntry runtime={runtime} ui={ui} />
        </Provider>,
        host
      );
    });
  });

  afterEach(() => {
    act(() => {
      ReactDOM.unmountComponentAtNode(host);
    });
    host.remove();
  });

  test('approves an existing account and revokes only an unclaimed approval', async () => {
    let items = [];
    runtime.request.mockImplementation(async (_path, method, body) => {
      if (method === 'GET') return { items };
      items = [
        { ...row, status: body.action === 'approve' ? 'approved' : 'revoked' }
      ];
      return {};
    });
    expect(runtime.request).not.toHaveBeenCalled();
    await act(async () => {
      button('运营 · 试用审批').click();
    });
    act(() => {
      Simulate.change(host.querySelector('input[type=email]'), {
        target: { value: 'trial@example.test' }
      });
    });
    await act(async () => {
      Simulate.submit(host.querySelector('form'));
    });
    expect(runtime.request).toHaveBeenCalledWith(endpoint, 'POST', {
      action: 'approve',
      email: 'trial@example.test',
      validDays: 7
    });
    expect(host.textContent).toContain('t***@example.test');
    expect(host.textContent).not.toContain('trial@example.test');
    await act(async () => {
      button('撤销资格').click();
    });
    expect(runtime.request).toHaveBeenCalledWith(endpoint, 'POST', {
      action: 'revoke',
      accountId: row.accountId
    });
    expect(host.textContent).toContain('已撤销');
    expect(button('撤销资格')).toBeUndefined();
  });

  test('hides approval rows and actions when the administrator switches accounts', async () => {
    let finish;
    runtime.request.mockReturnValue(
      new Promise(resolve => {
        finish = resolve;
      })
    );
    act(() => {
      button('运营 · 试用审批').click();
    });
    act(() => {
      store.dispatch({
        type: 'session',
        user: { ...admin, id: 'ordinary', role: 'user' }
      });
    });
    await act(async () => {
      finish({ items: [row] });
    });
    expect(host.textContent).toBe('');
    expect(runtime.request).toHaveBeenCalledTimes(1);
  });

  test('keeps the approved receipt if only the list refresh fails', async () => {
    runtime.request
      .mockResolvedValueOnce({ items: [] })
      .mockResolvedValueOnce(row)
      .mockRejectedValueOnce(new Error('offline'));
    await act(async () => {
      button('运营 · 试用审批').click();
    });
    act(() => {
      Simulate.change(host.querySelector('input[type=email]'), {
        target: { value: 'trial@example.test' }
      });
    });
    await act(async () => {
      Simulate.submit(host.querySelector('form'));
    });
    expect(host.textContent).toContain('已批准');
    expect(host.textContent).toContain('审批列表暂未更新');
    expect(host.querySelector('fieldset').disabled).toBe(true);
    expect(
      runtime.request.mock.calls.filter(([, method]) => method === 'POST')
    ).toHaveLength(1);
  });
});

import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import { IntlProvider } from 'react-intl';
import { Router } from 'react-router-dom';
import { createMemoryHistory } from 'history';
import CommunicatorDialogButtons from './CommunicatorDialogButtons.component';

jest.unmock('react-intl');

const intl = { formatMessage: message => message.defaultMessage };

test('clicking each menu label follows its link and closes the menu', () => {
  const history = createMemoryHistory();
  const host = document.body.appendChild(document.createElement('div'));
  const wrapper = mount(
    <IntlProvider locale="en">
      <Router history={history}>
        <CommunicatorDialogButtons intl={intl} onSearch={jest.fn()} />
      </Router>
    </IntlProvider>,
    { attachTo: host }
  );
  try {
    const anchor = host.querySelector('#communicator-dialog-buttons-menu-button');
    anchor.getBoundingClientRect = () => ({ top: 10, left: 10, bottom: 50, right: 50 });
    for (const [path, activation] of [
      ['/settings/help', () => expect(history.location.pathname).toBe('/settings/help')],
      ['https://www.cboard.io/terms-of-use/', () => {}]
    ]) {
      act(() => anchor.click());
      const row = document.querySelector('[role="menuitem"][href="' + path + '"]');
      expect(row.style.minHeight).toBe('48px');
      const label = row.querySelector('span');
      expect(label.textContent.trim()).not.toBe('');
      act(() => label.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
      activation();
      expect(wrapper.update().find(CommunicatorDialogButtons).state('menu')).toBeNull();
    }
  } finally {
    wrapper.unmount();
    host.remove();
  }
});

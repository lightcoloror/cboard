import React from 'react';
import { mount } from 'enzyme';
import fs from 'fs';
import path from 'path';
import CommunicationOnboardingDialog from './CommunicationOnboardingDialog.component';

describe('CommunicationOnboardingDialog', () => {
  test('explains both directions and completes from one clear action', () => {
    const onComplete = jest.fn();
    const wrapper = mount(
      <CommunicationOnboardingDialog open onComplete={onComplete} />
    );

    expect(wrapper.text()).toContain('患者表达');
    expect(wrapper.text()).toContain('接收理解');
    expect(wrapper.text()).toContain('离线优先');
    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '开始使用')
      .first()
      .simulate('click');

    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  test('keeps onboarding screen scrollable inside dialog while pinning the primary action row', () => {
    const css = fs.readFileSync(
      path.join(__dirname, 'CommunicationSupportPanel.css'),
      'utf8'
    );
    const screenStart = css.indexOf(
      '.CommunicationSupportPanel__onboardingScreen {'
    );
    const screenEnd = css.indexOf('}', screenStart);
    const actionsStart = css.indexOf(
      '.CommunicationSupportPanel__onboardingActions {'
    );
    const actionsEnd = css.indexOf('}', actionsStart);

    const screenRule = css.slice(screenStart, screenEnd);
    const actionsRule = css.slice(actionsStart, actionsEnd);

    expect(screenRule).not.toContain('min-height: 100%');
    expect(screenRule).toContain('overflow-y: auto');
    expect(actionsRule).toContain('flex: 0 0 auto');
  });
});

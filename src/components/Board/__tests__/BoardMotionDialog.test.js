import React from 'react';
import { mount } from 'enzyme';
import BoardMotionDialog from '../BoardMotionDialog';

it('names the dialog itself while preserving caller-supplied paper properties', () => {
  const view = mount(
    <BoardMotionDialog
      open
      aria-label="更多句子操作"
      PaperProps={{ className: 'existing-paper' }}
    >
      <button>取消</button>
    </BoardMotionDialog>
  );
  try {
    const dialog = document.querySelector('[role="dialog"].existing-paper');
    expect(dialog).not.toBeNull();
    expect(dialog.getAttribute('aria-label')).toBe('更多句子操作');
  } finally {
    view.unmount();
  }
});

it('keeps a visible heading as the accessible name for titled dialogs', () => {
  const view = mount(
    <BoardMotionDialog open aria-labelledby="draft-title">
      <h2 id="draft-title">未完成的表达</h2>
    </BoardMotionDialog>
  );
  try {
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog.getAttribute('aria-labelledby')).toBe('draft-title');
    expect(dialog.hasAttribute('aria-label')).toBe(false);
  } finally {
    view.unmount();
  }
});

it('uses 200ms smooth exit transition and collapses to 0ms under prefers-reduced-motion', () => {
  jest.useFakeTimers();
  const originalMatchMedia = window.matchMedia;
  const view = mount(
    <BoardMotionDialog open aria-label="更多句子操作">
      <button>取消</button>
    </BoardMotionDialog>
  );
  try {
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    view.setProps({ open: false });
    view.update();
    const exiting = document.querySelector('.MuiDialog-container');
    expect(exiting).not.toBeNull();
    expect(exiting.style.opacity).toBe('0');
    expect(exiting.style.transition).toContain('200ms');
    jest.advanceTimersByTime(220);
    view.update();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  } finally {
    view.unmount();
    window.matchMedia = originalMatchMedia;
    jest.useRealTimers();
  }

  window.matchMedia = jest.fn(query => ({
    matches: query === '(prefers-reduced-motion: reduce)',
    media: query,
    addListener: jest.fn(),
    removeListener: jest.fn()
  }));
  const reduced = mount(
    <BoardMotionDialog open aria-label="无动画弹窗">
      <button>关闭</button>
    </BoardMotionDialog>
  );
  try {
    expect(reduced.find('ForwardRef(Dialog)').prop('transitionDuration')).toBe(0);
  } finally {
    reduced.unmount();
    window.matchMedia = originalMatchMedia;
  }
});

it('targets the visible state during entering and returns keyboard focus on close', () => {
  jest.useFakeTimers();
  const trigger = document.createElement('button');
  document.body.appendChild(trigger);
  trigger.focus();
  const view = mount(<BoardMotionDialog open aria-label="更多"><button>关闭</button></BoardMotionDialog>);
  try {
    expect(document.querySelector('.MuiDialog-container').style.opacity).toBe('1');
    jest.advanceTimersByTime(100);
    expect(document.querySelector('.MuiDialog-container').contains(document.activeElement)).toBe(true);
    view.setProps({ open: false });
    jest.advanceTimersByTime(280);
    expect(document.activeElement).toBe(trigger);
  } finally {
    view.unmount();
    trigger.remove();
    jest.useRealTimers();
  }
});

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

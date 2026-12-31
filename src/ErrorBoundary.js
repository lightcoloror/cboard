import { boardPreferenceStorage, boardSessionStorage } from './demoMode';
import React from 'react';

export default class ErrorBoundary extends React.Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  reset = () => {
    try {
      boardPreferenceStorage().removeItem('tuyujia-last-tab');
      boardSessionStorage().removeItem('tuyujia-wechat-guidance-dismissed');
    } catch (_) {
      // Remount even when browser storage is disabled.
    }
    this.setState({ failed: false });
  };

  render() {
    if (!this.state.failed) return this.props.children;
    const style = { minHeight: 48, fontSize: '1rem', marginBottom: 12 };
    return (
      <main role="alert" lang="zh-CN" style={{ padding: 24 }}>
        <h1>页面暂时无法显示</h1>
        <button style={style} onClick={() => window.location.reload()}>重新加载</button>
        <br />
        <button style={style} onClick={this.reset}>
          重置临时界面状态（保留个人图与护照）
        </button>
      </main>
    );
  }
}
